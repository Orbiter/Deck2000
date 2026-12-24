'use strict';

// Enhance the printed pin map and reference table in place, including on file://.
(() => {
  const find = selector=>document.querySelector(selector);
  const list = selector=>[...document.querySelectorAll(selector)];
  const normalize = s=>s.toUpperCase().replaceAll('²','2').replace(/[^A-Z0-9+]/g,'');
  // Preserve terminal polarity in signal searches, including a standalone −.
  const signalKey = s=>normalize(s.replace(/[−-]$/, ' MINUS'));
  const index = find('#pinout-search');
  if (index) {
    const cards = list('.pin-cards a');
    index.hidden = false;
    index.oninput = ()=>{
      // Keep the model number with “Pi” so “Pi 5” does not match every pin 5.
      const terms=index.value.trim().replace(/\bpi\s+(?=\d\b)/i,'Pi').split(/\s+/).map(signalKey);
      for (const card of cards) {
        const words=card.dataset.search.split(/\s+/).map(signalKey);
        const name=normalize(card.querySelector('strong').textContent);
        card.hidden=!terms.every(term=>name.includes(term) || (!/^PI\d+$/.test(term) && words.some(word=>word.includes(term))));
      }
      find('#no-pinouts').hidden = cards.every(card=>card.hidden);
    };
    return;
  }
  const svg = find('.pin-map');
  const tools = find('.pin-tools'), detail = find('.pin-detail');
  const layout=find('.pin-workbench').dataset.layout;
  const search = tools.querySelector('input'), labels = find('.pin-labels'), channel = find('.channel-select');
  const action = key=>find('[data-action="'+key+'"]');
  const filters = list('[data-filter]'), ports = list('[data-port]');
  const banks = new Map(filters.filter(b=>b.dataset.contacts).map(b=>
    [b.dataset.filter,new Set(b.dataset.contacts.split(' '))]));
  const mobile = matchMedia('(max-width:680px)');
  const pins = list('#pin-table-1 tbody tr').map(row=>{
    const [number,name,role,detail,note] = [...row.cells].map(cell=>cell.textContent);
    const alt = row.dataset.alt.split(' ').filter(Boolean);
    const [pad,contact] = list('[data-pin="'+number+'"]');
    const [title,signal] = contact.querySelectorAll('text');
    const [x,y]=contact.getAttribute('transform').match(/[\d.]+/g).map(Number);
    return {row,number,name,role,detail,note,alt,pad,contact,title,signal,x,y,subcaption:signal?.textContent,
      channel:row.dataset.channel,caption:title.textContent,group:row.dataset.group};
  });
  const routes = {
    i2c:/^(SDA|SCL|I2C\d)/, spi:/^(SPI|HSPI|FSPI|SUBSPI)/, uart:/^(TX|RX|CTS|RTS|U[01]|UART)/,
    gpio:/^(GPIO\d|Digital_IO)/, debug:/^(ICSP|SWD)/,
    pwm:/^PWM/, pcm:/^PCM/, i2s:/^I2S/, pio:/^PIO/, clock:/^GPCLK/,adc:/^ADC/,touch:/^TOUCH/
  };
  function signalFor(pin,group) {
    if (banks.has(group)) return banks.get(group).has(pin.number) ? pin.role : undefined;
    if (group==='all' || group===pin.group) return pin.role;
    if (pin.group==='reserved') return;
    if (group==='gpio' && pin.name.startsWith('GPIO')) return 'Digital I/O';
    return pin.alt.find(fn=>routes[group]?.test(fn));
  }
  const singleLetters=new Set(pins.filter(p=>/^[A-Z]$/.test(p.name)).map(p=>p.name));
  function matches(pin,q) {
    if (!q) return true;
    if (layout==='breakout' && singleLetters.has(q)) return pin.name===q;
    if (layout==='breakout' && signalKey(pin.name)===q) return true;
    if (channel && /^(?:CH(?:ANNEL)?)?\d+$/.test(q)) return pin.channel===q.match(/\d+/)[0];
    if (/^(?:PIN)?\d+$/.test(q)) return +q.replace('PIN','')===+pin.number.replace(/^J\d+\./,'');
    if (/^(BCM|GPIO)\d+$/.test(q)) return pin.name===(layout==='paired'?q.replace('BCM','GPIO'):q) || pin.alt.includes(q);
    if (/^(J[123]|L|R|SWD|ICSP|TP)\d+$/.test(q)) return normalize(pin.number)===q;
    if (layout==='edges' && /^(D|A|GP)\d+$/.test(q)) return [pin.number,pin.name,...pin.alt].includes(q);
    const key=layout==='breakout'?signalKey:normalize;
    return [pin.number,pin.name,pin.role,pin.group,...pin.alt].some(s=>key(s).includes(q));
  }
  // Match a bus number as well as a protocol. For example, SDA1's
  // companion is SCL1, not every possible I²C clock on the chip.
  function relatedPins(pin) {
    if (channel) return pins.filter(p=>p!==pin && (pin.channel!==undefined ?
      p.channel===pin.channel : p.channel===undefined && p.name===pin.name));
    if (layout==='single') return pins.filter(p=>p!==pin && p.alt.length && pin.alt.length);
    const filter=group==='all' || group==='gpio' || banks.has(group) ? pin.group : group;
    if (layout==='breakout') {
      // The stereo amplifier has two independent bridged speaker pairs.
      if (filter==='speaker' && /^[LR][+−]$/.test(pin.name))
        return pins.filter(p=>p!==pin && p.group===filter && p.name[0]===pin.name[0]);
      // Keep control inputs, speed and output terminals for one motor together.
      const motor=p=>/^(?:Motor|Control|Speed) ([AB])$/.exec(p.role)?.[1];
      const side=motor(pin);
      return pins.filter(p=>p!==pin && (side?motor(p)===side:p.group===filter));
    }
    // A pin can carry multiple instances of one protocol, e.g. RP1 UART0 and UART4.
    const bus=fn=>fn
      .replace(/^(SDA|SCL)(\d).*/,'I2C$2').replace(/^(TXD|RXD|CTS|RTS)(\d).*/,'UART$2')
      .replace(/^((?:SPI|I2C|UART)\d).*/,'$1');
    const buses=p=>{
      if (group==='all' && routes[filter].test(p.role) && /\d/.test(p.role)) return [bus(p.role)];
      return p.alt.filter(fn=>routes[filter].test(fn)).map(bus);
    };
    const protocol=['i2c','spi','uart'].includes(filter);
    const active=protocol && (layout==='paired' || layout==='edges') ?
      buses(pin).filter(fn=>/^(SPI|I2C|UART)\d$/.test(fn)) : [];
    const pwmSlice=layout==='edges' && filter==='pwm' && pin.alt.find(fn=>/^PWM\d+[AB]$/.test(fn));
    return pins.filter(p=>{
      if (p===pin || filter==='gpio') return false;
      if (filter==='power') return p.name===pin.name;
      if (!signalFor(p,filter)) return false;
      if (filter==='i2c' && layout==='edges' && !active.length) return p.role.startsWith('OLED')===pin.role.startsWith('OLED');
      if (pwmSlice) return p.alt.some(fn=>fn.slice(0,-1)===pwmSlice.slice(0,-1));
      return !active.length || buses(p).some(bus=>active.includes(bus));
    });
  }
  let group='all', selected, zoom=1, flipped=false, face=false, bank='';
  const readout = find('.pin-readout'), related = find('.pin-related');
  function add(parent,tag,text) {
    const child = document.createElement(tag);
    child.textContent = text;
    parent.append(child);
    return child;
  }
  function describe(pin,visible) {
    readout.replaceChildren();
    related.replaceChildren();
    if (pin?.dataset?.port) {
      add(readout,'small','On the board');
      add(readout,'h2',pin.getAttribute('aria-label'));
      add(readout,'p',pin.dataset.note);
      const socket=find('#socket-'+pin.dataset.port);
      if (socket) add(readout,'a','View connector pinout').href='#'+socket.id;
    } else if (pin) {
      const position=layout==='paired' ? (pin.number%2?'Inner':'Outer')+' row' :
        layout==='dual' || layout==='edges' ? 'Marking '+pin.detail :
        layout==='single' && pin.alt.length ? 'GPIO mode · '+pin.detail : pin.detail;
      add(readout,'small','Contact '+pin.number+' · '+position);
      const route=signalFor(pin,group);
      add(readout,'h2',pin.name+' · '+(route || pin.role));
      if (route && route!==pin.role) add(readout,'p','Common use · '+pin.role);
      add(readout,'p',pin.note);
      if (pin.alt.length && layout==='paired') {
        add(readout,'p','3.3 V logic · '+pin.detail);
        const dl = add(readout,'dl','');
        pin.alt.forEach((value,i)=>{
          if (value==='-') return;
          add(dl,'dt','ALT'+i);
          add(dl,'dd',value);
        });
      } else if (pin.alt.length) add(readout,'p',layout==='single' ?
        'Other modes on SEN-US01 · UART '+pin.alt[0]+' · I²C '+pin.alt[1] : pin.alt.join(' · '));
      const peers = relatedPins(pin);
      if (peers.length) {
        add(related,'strong','Related pins');
        for (const p of peers) {
          const button=add(related,'button',p.number);
          button.title=p.name+' · '+p.role;
          button.onclick=()=>select(p);
        }
      }
    } else if (bank!=='') {
      add(readout,'small','Servo port');
      add(readout,'h2','Channel '+bank);
      add(readout,'p','PWM is nearest the chip. V+ is in the middle and GND is at the edge.');
      for (const p of visible) add(related,'button',p.name).onclick=()=>select(p);
    } else {
      add(readout,'small',visible.length+' of '+pins.length+' pins');
      add(readout,'h2',!visible.length?'No matches':search.value?'Search results':
        group==='all'?'Explore the header':filters.find(b=>b.dataset.filter===group).textContent);
      add(readout,'p',!visible.length?'Try a physical number, GPIO name or signal.':
        group==='all'?'Select a contact on the board or the diagram. Use the arrow keys to move between contacts.':
        banks.has(group)?'Select a highlighted contact to see its function.':
        'Highlighted contacts support this function. Alternate routes require configuration. Select a pin to inspect its settings.');
    }
  }
  function render() {
    const q=layout==='breakout'?signalKey(search.value.trim()):normalize(search.value), visible=[];
    if (channel) channel.value=bank;
    for (const button of filters) button.setAttribute('aria-pressed',button.dataset.filter===group);
    const color=filters.find(b=>b.dataset.filter===group).style.getPropertyValue('--signal');
    for (const p of pins) {
      const role=signalFor(p,group);
      const show=!!role && matches(p,q) && (bank==='' || p.channel===bank);
      if (show) visible.push(p);
      const position=layout==='dual'||layout==='edges'||channel||p.number.includes('.')?p.number:'Pin '+p.number;
      p.title.textContent=labels.value==='number'?position:labels.value==='role'?p.role:
        labels.value==='marking'?p.detail:p.caption;
      const displayRole=layout==='single' && (!role || role===p.role) ? p.detail : role || p.role;
      if (p.signal) {
        p.signal.textContent=labels.value==='bcm'?position:displayRole.replace(/_N$/,'');
        if (layout==='edges') {
          if (p.subcaption===p.number) p.signal.textContent=p.number;
          else if (labels.value==='marking' && p.detail!==p.name) p.signal.textContent=p.name;
          else if (group==='all') p.signal.textContent=p.subcaption;
          else if (group==='gpio' && role) p.signal.textContent='Digital I/O';
          p.signal.setAttribute('font-size',p.signal.textContent.length>10?12:16);
        }
        if (layout==='paired') p.signal.setAttribute('font-size',p.signal.textContent.length>10?12:16);
      }
      p.contact.querySelector('.signal').style.fill=show ? color : '';
      p.contact.setAttribute('aria-pressed',p===selected);
      p.row.classList.toggle('chosen',p===selected);
      for (const el of [p.pad,p.contact]) {
        el.classList.toggle('chosen',p===selected);
        el.classList.toggle('dim',!show && p!==selected);
      }
    }
    for (const port of ports) port.setAttribute('aria-pressed',selected===port);
    describe(selected,visible);
    action('copy').textContent='Copy link';
    return visible;
  }
  function update() {
    const hash=selected?.row?.id || selected?.dataset?.port || (bank!==''?'channel-'+bank:group==='all'?'':group);
    const url=new URL(location.href);
    url.hash=hash;
    history.replaceState(null,'',url);
    render();
  }
  function select(pin) {
    selected=pin;
    bank='';
    if (pin?.row && !signalFor(pin,group)) group='all';
    search.value='';
    update();
  }
  function showChannel(value) {
    selected=null;
    group='all';
    bank=value;
    search.value='';
    update();
  }
  function resize() {
    const narrow=mobile.matches && layout!=='single';
    svg.setAttribute('width',narrow ? (face?384:576) : 960);
    svg.setAttribute('viewBox',narrow ? (face?'0 0 384 760':'384 0 576 760') : '0 0 960 760');
    svg.style.width=zoom*100+'%';
    action('face').textContent=face?'Show header':'Show board';
    action('out').disabled=zoom<=1;
    action('in').disabled=zoom>=3;
    for (const port of ports) port.setAttribute('tabindex',narrow&&!face?'-1':'0');
    for (const p of pins) p.contact.setAttribute('tabindex',narrow&&face?'-1':'0');
  }
  function rotate(value) {
    flipped=value;
    action('rotate').setAttribute('aria-pressed',flipped);
    if (layout!=='single') find('.board-face').setAttribute('transform',flipped?'rotate(180 140 220)':'');
    const center=layout==='single'?'480 394':'672 380';
    find('.contact-bank').setAttribute('transform',flipped?'rotate(180 '+center+')':'');
    for (const text of list('.contact-bank .upright')) text.setAttribute('transform',flipped?'rotate(180)':'');
  }
  function reset() {
    face=flipped=false;
    zoom=1;
    group='all';
    labels.value='both';
    rotate(false);
    resize();
    select(null);
  }
  function reveal(pin) {
    if (face && mobile.matches) { face=false; resize(); }
    pin.contact.scrollIntoView({block:'center',inline:'nearest'});
  }
  function restore() {
    const key=location.hash.slice(1);
    selected=pins.find(p=>p.row.id===key) || ports.find(p=>p.dataset.port===key);
    bank=channel && /^channel-([0-9]|1[0-5])$/.test(key) ? key.slice(8) : '';
    group=filters.find(b=>b.dataset.filter===key)?.dataset.filter || 'all';
    search.value='';
    face=!!selected?.dataset?.port;
    resize();
    render();
    if (selected?.row) reveal(selected);
    else if (selected || group!=='all' || bank!=='') tools.scrollIntoView({block:'start'});
  }
  function activate(el,item) {
    if (el!==item.pad) el.setAttribute('role','button');
    el.onclick=()=>select(item);
    el.onkeydown=e=>{
      if (e.key==='Enter'||e.key===' ') {
        e.preventDefault();
        select(item);
      }
    };
  }
  for (const p of pins) {
    for (const el of [p.contact,p.pad]) {
      activate(el,p);
      for (const event of ['pointerenter','pointerleave','focus','blur']) el.addEventListener(event,()=>{
        const on=event==='pointerenter'||event==='focus';
        for (const target of [p.contact,p.pad]) target.classList.toggle('lit',on);
      });
    }
    p.contact.addEventListener('keydown',e=>{
      const direction={ArrowDown:1,ArrowUp:-1,ArrowLeft:-1,ArrowRight:1}[e.key];
      if (!direction) return;
      e.preventDefault();
      const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';
      const axis=horizontal?'x':'y', across=horizontal?'y':'x';
      const step=flipped?-direction:direction;
      const distance=q=>Math.abs(q[axis]-p[axis])+Math.abs(q[across]-p[across]);
      // Opposite edges can have different contact counts, as on the HW-104.
      pins.filter(q=>(q[axis]-p[axis])*step>0 && (!horizontal || q.y===p.y || layout==='breakout'))
        .sort((a,b)=>distance(a)-distance(b))[0]?.contact.focus();
    });
  }
  for (const port of ports) activate(port,port);
  for (const a of list('table a[href^="#pin-"]')) a.onclick=event=>{
    event.preventDefault();
    const pin=pins.find(p=>'#'+p.row.id===a.hash);
    select(pin);
    reveal(pin);
    pin.contact.focus({preventScroll:true});
  };
  for (const button of filters) button.onclick=()=>{
    group=button.dataset.filter;
    select(null);
  };
  if (channel) {
    channel.onchange=()=>showChannel(channel.value);
    for (const a of list('table a[href^="#channel-"]')) a.onclick=e=>{
      e.preventDefault();
      showChannel(a.hash.slice(9));
      reveal(pins.find(p=>p.channel===bank));
    };
  }
  labels.onchange=render;
  search.oninput=()=>{
    selected=null;
    bank='';
    group='all';
    update();
  };
  search.onkeydown=e=>{
    if (e.key==='Enter') {
      if (channel && /^(?:CH(?:ANNEL)?)?([0-9]|1[0-5])$/.test(normalize(search.value))) {
        showChannel(normalize(search.value).match(/\d+/)[0]);
        reveal(pins.find(p=>p.channel===bank));
        return;
      }
      const first=render()[0];
      if (first) { select(first); reveal(first); }
    }
  };
  action('rotate').onclick=()=>rotate(!flipped);
  action('face').onclick=()=>{face=!face; zoom=1; resize();};
  for (const key of ['in','out']) action(key).onclick=()=>{
    zoom+=key==='in' ? 0.5 : -0.5;
    resize();
    if (selected?.row && !face) reveal(selected);
  };
  action('reset').onclick=reset;
  action('copy').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(location.href);
      action('copy').textContent='Copied';
    } catch { window.prompt('Copy this link',location.href); }
  };
  action('print').onclick=()=>window.print();
  tools.hidden=detail.hidden=action('print').hidden=false;
  mobile.addEventListener('change',resize);
  window.addEventListener('hashchange',restore);
  window.addEventListener('load',restore);
  window.addEventListener('beforeprint',()=>{
    svg.setAttribute('width',960);
    svg.setAttribute('viewBox','0 0 960 760');
  });
  window.addEventListener('afterprint',resize);
  restore();
})();

