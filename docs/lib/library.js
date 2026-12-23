'use strict';

function mountLibrary(catalogs) {
  const $ = selector => document.querySelector(selector);
  const list = $('#list'), query = $('#query'), types = $('#types');
  const detail = $('#detail');
  const partsById = new Map(catalogs.parts.entries.map(item => [item.id,item]));
  const references = new Map([...catalogs.construction.entries, ...catalogs.electronics.entries]
    .map(item => [item.id,item]));
  const electronicGroups = new Set(catalogs.electronics.entries.map(item => item.group));
  const picker = createPicker();
  const facets = new Map();
  const defaultSection = $('.sections [aria-current="page"]').dataset.view;
  let section, library, format, expanded, stopEditing, toastTimer, helperOrigin;
  let rows = [], editingSearch = false;

  const themeButton = $('#theme');
  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }
  function applyTheme(mode) {
    document.documentElement.dataset.theme = mode;
    themeButton.setAttribute('aria-pressed', isDark());
    themeButton.title = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
    for (const row of rows) row.view.redraw();
    picker.redraw();
  }
  applyTheme(document.documentElement.dataset.theme);
  themeButton.onclick = () => {
    theme = isDark() ? 'light' : 'dark';
    applyTheme(theme);
    try { localStorage.setItem('deck2000.theme', theme); } catch { /* Keep this session's choice. */ }
  };
  systemTheme.onchange = () => {
    if (!theme) applyTheme(systemTheme.matches ? 'dark' : 'light');
  };

  function notify(message) {
    const toast = $('#toast');
    (detail.open ? detail : document.body).append(toast);
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, 5000);
  }

  function buildFacets(rows,types,facets,list) {
    types.replaceChildren();
    facets.clear();
    const labels = new Map();
    for (const {item} of rows) {
      const group = item.group;
      const label = item.name.toLowerCase() === group ? item.name : group[0].toUpperCase()+group.slice(1);
      labels.set(group,item.facetName || label);
    }
    const priority = group => group === 'controllers' ? -1 : group === 'custom' ? 1 : 0;
    for (const [group, caption] of [...labels].sort(([a],[b]) => priority(a) - priority(b))) {
      const label = document.createElement('label');
      label.className = 'facet';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = group;
      input.setAttribute('aria-controls',list.id);
      const name = document.createElement('span');
      name.textContent = caption;
      const count = document.createElement('small');
      label.append(input, name, count);
      types.append(label);
      facets.set(group, {input, name, count});
    }
  }

  function buildFormats() {
    const box = $('#format'), controls = $('.format');
    box.replaceChildren();
    controls.hidden = library.param === 'helper' || !library.formats.length;
    if (controls.hidden) return;
    for (const key of library.formats) {
      const option = $('#format-option').content.firstElementChild.cloneNode(true);
      const input = option.querySelector('input');
      input.value = key;
      input.disabled = library.formats.length === 1;
      option.append(key.toUpperCase());
      box.append(option);
    }
  }

  function filterRows(rows,format,query,facets,all) {
    const term = query.value.toLowerCase().trim();
    const selected = [...facets.values()].filter(f => f.input.checked);
    const counts = new Map();
    let total = 0, visible = 0;
    for (const {item, el} of rows) {
      const match = item.files[format] && item.search.includes(term);
      if (match) {
        total++;
        for (const group of item.groups) counts.set(group, (counts.get(group) || 0) + 1);
      }
      el.hidden = !match || (selected.length > 0 && !item.groups.some(group => facets.get(group)?.input.checked));
      if (!el.hidden) visible++;
    }
    for (const [group, facet] of facets) {
      facet.count.textContent = counts.get(group) || 0;
      facet.input.disabled = !counts.has(group) && !facet.input.checked;
    }
    all.querySelector('small').textContent = total;
    all.setAttribute('aria-pressed',selected.length === 0);
    return {selected,visible};
  }

  function filter() {
    const {selected,visible} = filterRows(rows,format,query,facets,$('#all'));
    $('#selection').textContent = !selected.length ? 'All' :
      selected.length === 1 ? selected[0].name.textContent : selected.length + ' selected';
    const singular = library.param === 'helper' ? 'component' : library.param;
    const plural = library.param === 'helper' ? 'components' : library.key;
    $('#count').textContent = visible + ' ' + (visible === 1 ? singular : plural);
    $('#empty').hidden = visible > 0;
    $('#empty p').textContent = library.entries.length ?
      'No matching ' + plural + ' found.' : 'No ' + plural + ' available.';
    $('#clear').hidden = !library.entries.length;
  }

  function selectFormat(next) {
    format = next;
    for (const input of document.querySelectorAll('#format input')) input.checked = input.value === format;
    showFiles(rows,format);
  }

  function showFiles(rows,format) {
    for (const {el,item,view} of rows) {
      const file = item.files[format];
      if (!file?.editable && !el.querySelector('form').hidden) el.querySelector('.cancel').click();
      el.querySelector('.note').hidden = !file?.editable && !item.description;
      el.querySelector('.edit').hidden = !file?.editable || !el.querySelector('form').hidden;
      view.select(file,format);
    }
  }

  // The editor occupies the Models grid, so its picker can borrow the
  // inactive catalog cards without creating a second set of views.
  function createPicker() {
    const dialog = $('#picker'), list = $('#picker-list');
    const query = dialog.querySelector('input[type=search]');
    const types = dialog.querySelector('.picker-types'), all = dialog.querySelector('.facet');
    const tabs = dialog.querySelectorAll('[data-library]');
    const results = dialog.querySelector('.picker-results');
    const facets = new Map();
    let library = catalogs.parts, rows = [], insert, inspected, scroll = 0;

    function preview(row) {
      if (inspected) {
        inspected.el.classList.remove('inspected');
        setExpandButton(inspected.el,false);
        results.scrollTop = scroll;
        inspected = null;
      } else if (row) {
        scroll = results.scrollTop;
        inspected = row;
        row.el.classList.add('inspected');
        setExpandButton(row.el,true);
        results.scrollTop = 0;
        row.view.focus();
      }
    }

    function filter() {
      preview();
      const {visible} = filterRows(rows,'obj',query,facets,all);
      dialog.querySelector('[role=status]').textContent = visible + ' shown';
      dialog.querySelector('.picker-empty').hidden = visible > 0;
      results.scrollTop = 0;
    }
    function show(next) {
      preview();
      if (next !== library) {
        query.value = '';
        facets.clear();
        scroll = 0;
      }
      library = next;
      for (const tab of tabs) tab.setAttribute('aria-pressed',tab.dataset.library === library.key);
      query.placeholder = 'Search ' + library.key + '…';
      query.setAttribute('aria-label','Search ' + library.key);
      dialog.querySelector('strong').textContent = library.noun + ' types';
      library.rows ??= library.entries.map(createCard);
      rows = library.rows.filter(row => row.item.files.obj);
      list.replaceChildren(...rows.map(row => row.el));
      if (!facets.size) buildFacets(rows,types,facets,list);
      showFiles(rows,'obj');
      filter();
      results.scrollTop = scroll;
    }
    function close() {
      if (!dialog.open) return;
      preview();
      scroll = results.scrollTop;
      dialog.close();
      list.replaceChildren();
      insert = null;
    }
    for (const tab of tabs) tab.onclick = () => show(catalogs[tab.dataset.library]);
    query.oninput = types.onchange = filter;
    all.onclick = () => {
      for (const {input} of facets.values()) input.checked = false;
      filter();
    };
    dialog.querySelector('.picker-empty button').onclick = () => {
      query.value = '';
      all.click();
      query.focus();
    };
    dialog.querySelector('.picker-close').onclick = close;
    dialog.oncancel = event => {
      event.preventDefault();
      if (inspected) preview();
      else close();
    };
    return {
      open(callback) {
        insert = callback;
        dialog.showModal();
        show(library);
      },
      add(item) {
        const accept = insert;
        close();
        accept(library.param,item.id);
      },
      active:() => dialog.open,
      redraw() { if (dialog.open) for (const row of rows) row.view.redraw(); },
      close, preview
    };
  }

  const trimColors = {
    '#ff4819':'Orange', '#3ef4e4':'Cyan', '#edf1e8':'Ivory', '#ffbd20':'Yellow',
    '#9864ff':'Violet', '#d2ff17':'Lime', '#ff2951':'Pink', '#53617a':'Slate'
  };

  function addPartsList(el, bill) {
    const rows = new Map();
    const info = el.querySelector('.info');
    const section = $('#parts-list').content.firstElementChild.cloneNode(true);
    const parts = section.querySelector('.print-parts');
    const decor = section.querySelector('.decor-parts');
    const count = bill.parts.reduce((n,row)=>n+(row.decor ? row.quantity : 0),0);
    if (count) {
      decor.hidden = decor.previousElementSibling.hidden = false;
      decor.previousElementSibling.querySelector('span').textContent = count + (count === 1 ? ' glue-on piece' : ' glue-on pieces');
    }
    const total = count ? bill.count + ' total' : bill.count + (bill.count === 1 ? ' part' : ' parts');
    section.querySelector('.parts-total').textContent =
      total + (bill.modified ? ' · ' + bill.modified + ' modified' : '');
    for (const {part, variant, quantity, file, decor:trim, colors, instanceIds} of bill.parts) {
      const row = $('#print-part').content.firstElementChild.cloneNode(true);
      for (const id of instanceIds) rows.set(id,row);
      row.querySelector('.quantity').textContent = quantity + '×';
      const link = row.querySelector('a');
      const entry = partsById.get(part);
      const named = entry?.group === 'custom' || (['plate','mount','handle','strut'].includes(entry?.group) && entry.name !== part);
      link.href = '#view=parts&format=stl' + (named ? '&type=' + entry.group : '') + '&part=' + part;
      link.textContent = variant ? 'Base · ' + part : named ? entry.name : part;
      if (variant) {
        const label = row.querySelector('strong');
        label.hidden = false;
        label.textContent = variant + ' · Modified';
      }
      const button = row.querySelector('button');
      button.title = 'Download ' + file.name;
      button.setAttribute('aria-label', button.title);
      button.onclick = async () => {
        button.disabled = true;
        try {
          download({name:file.name, blob:await DeckCatalog.read(file)});
        } catch {
          notify('Could not prepare ' + file.name + '.');
        } finally {
          button.disabled = false;
        }
      };
      if (colors) for (const [color,qty] of colors) {
        const swatch = document.createElement('span');
        swatch.className = 'filament';
        const nameplate = !color && part.startsWith('decor_deck2000_');
        const finish = nameplate ? 'Graphite → ivory at 1.2 mm' : trimColors[color] || color || 'As modeled';
        swatch.style.setProperty('--swatch',nameplate ? 'linear-gradient(135deg,#172132 50%,#edf1e8 50%)' : color);
        swatch.textContent = qty + '× ' + finish;
        link.parentElement.append(swatch);
      }
      (trim ? decor : parts).append(row);
    }
    for (const [key,selector] of [['construction','.helper-parts'],['electronics','.electronic-parts']]) {
      const list = section.querySelector(selector);
      let count = 0;
      for (const {id, name, quantity, instanceIds} of bill.helpers) {
        const item = references.get(id);
        if (item.section !== key) continue;
        count += quantity;
        const row = document.createElement('li');
        for (const instance of instanceIds) rows.set(instance,row);
        const amount = document.createElement('span');
        amount.className = 'quantity';
        amount.textContent = quantity + '×';
        const link = document.createElement('a');
        link.href = item.href;
        link.textContent = name;
        row.append(amount, link);
        list.append(row);
      }
      const heading = list.previousElementSibling;
      heading.hidden = list.hidden = !count;
      heading.querySelector('span').textContent = count;
    }
    const open = document.createElement('button');
    open.className = 'btn show-parts';
    open.textContent = 'Parts list · ' + total;
    open.onclick = () => {
      el.querySelector('.expand').click();
      const title = section.querySelector('h3');
      title.focus({preventScroll:true});
      title.scrollIntoView({block:'start'});
    };
    info.querySelector('.model-actions').append(open);
    info.append(section);
    let current;
    return id => {
      current?.removeAttribute('aria-current');
      current = rows.get(id);
      if (!current) return;
      current.setAttribute('aria-current','true');
      current.scrollIntoView({block:'nearest',inline:'nearest'});
    };
  }

  // Keep the 3D canvas mounted so switching views preserves the camera.
  function showDrawings(el,pages,filename,startOpen,onMode) {
    const panel=el.querySelector('.panel');
    const stage=document.createElement('div');
    stage.className='circuit';
    const tabs=document.createElement('div');
    tabs.className='circuit-tabs';
    const button=(parent,label,action,title=label)=>{
      const b=document.createElement('button');
      b.textContent=label;
      b.title=title;
      b.setAttribute('aria-label',title);
      b.onclick=action;
      parent.append(b);
      return b;
    };
    const mode=active=>{
      stage.hidden=!active;
      model.setAttribute('aria-pressed',!active);
      diagram.setAttribute('aria-pressed',active);
    };
    const model=button(tabs,'3D',()=>{mode(false);onMode(false)},'Show 3D model');
    const diagram=button(tabs,'Wiring',()=>{mode(true);onMode(true)},'Show wiring diagram');
    const scroll=document.createElement('div');
    scroll.className='circuit-scroll';
    const drawings=pages.map((page,i)=>WiringDiagrams.render(page,i,pages.length));
    const sheet=document.createElement('div');
    sheet.className='circuit-sheet';
    scroll.append(sheet);
    stage.append(scroll);
    const tools=document.createElement('div');
    tools.className='circuit-tools';
    const picker=document.createElement('select');
    picker.setAttribute('aria-label','Wiring step');
    pages.forEach(({label},i)=>picker.add(new Option((i+1)+' · '+label,i)));
    let step=0,zoom=1;
    function resize(){
      sheet.style.width=zoom*100+'%';
      scroll.scrollLeft=(scroll.scrollWidth-scroll.clientWidth)/2;
      scroll.scrollTop=(scroll.scrollHeight-scroll.clientHeight)/2;
      smaller.disabled=zoom===1;
      larger.disabled=zoom>=4;
    }
    function selectStep(n) {
      step=n;
      picker.value=String(n);
      sheet.innerHTML=drawings[n];
      zoom=1;
      resize();
      prev.disabled=n===0;
      next.disabled=n===pages.length-1;
    }
    const prev=button(tools,'‹',()=>selectStep(step-1),'Previous wiring step');
    tools.append(picker);
    picker.onchange=()=>selectStep(Number(picker.value));
    const next=button(tools,'›',()=>selectStep(step+1),'Next wiring step');
    if(pages.length===1) prev.hidden=picker.hidden=next.hidden=true;
    const smaller=button(tools,'−',()=>{zoom-=.5;resize()},'Zoom out');
    const larger=button(tools,'+',()=>{zoom+=.5;resize()},'Zoom in');
    button(tools,'Fit',()=>{zoom=1;resize()},'Fit diagram');
    const save=button(stage,'↓ SVG',()=>{
      const doc=`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${600*pages.length}">`+
        drawings.map((svg,i)=>`<g transform="translate(0 ${i*600})">${svg}</g>`).join('')+'</svg>';
      download({name:filename+'.svg',blob:new Blob([doc],{type:'image/svg+xml'})});
    },'Download all wiring steps as SVG');
    save.className='btn circuit-save';
    function highlight(target) {
      const trace=target.closest('.trace');
      const old=sheet.querySelector('.selected');
      old?.classList.remove('selected');
      if(trace && trace!==old) trace.classList.add('selected');
    }
    sheet.onclick=e=>highlight(e.target);
    sheet.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();highlight(e.target)}
    };
    stage.append(tools);
    panel.append(tabs,stage);
    mode(startOpen);
    selectStep(0);
  }

  function add(parent,tag,text,style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    parent.append(node);
    return node;
  }

  // Build just the active diagram. Both ends of a connection use the same plan.
  function showWiring(row, selected) {
    const {el,item} = row;
    const hostView = item.wiring.host;
    let active=!!selected;
    const choices = catalogs.electronics.entries.filter(entry =>
      entry.wiring && !!entry.wiring.host !== !!hostView);
    const section = document.createElement('section');
    section.className = 'wiring';
    const title = add(section,'h3','Wiring');
    add(title,'span',item.wiring.type);
    const label = add(section,'label',hostView ? 'Device' : 'Controller');
    const select = add(label,'select');
    const groups = new Map();
    for (const entry of choices) {
      const group = entry.facetName;
      if (!groups.has(group)) {
        const options = add(select,'optgroup');
        options.label = group;
        groups.set(group,options);
      }
      add(groups.get(group),'option',entry.name).value = entry.id;
    }
    let input = new URLSearchParams(location.hash.slice(1)).get('input');
    const plan = add(section,'div',null,'connection');
    plan.setAttribute('aria-live','polite');
    function setMode(open) {
      active=open;
      const params = new URLSearchParams(location.hash.slice(1));
      params.set('connect',select.value);
      if (input) params.set('input',input);
      else params.delete('input');
      if(open) params.delete('preview');
      else params.set('preview','3d');
      history.replaceState(history.state,'','#'+params);
    }
    function render() {
      const other = choices.find(entry=>entry.id===select.value);
      const host = hostView ? item.wiring : other.wiring;
      const device = hostView ? other.wiring : item.wiring;
      const inputs = device.inputs;
      if (!inputs || !Object.hasOwn(inputs,input)) input = inputs && Object.keys(inputs)[0];
      const connection=device.connect(host,input);
      const {blocks,steps,caution,reason,supply:powerInput,example,docs=[]} = connection;
      el.querySelectorAll('.circuit,.circuit-tabs').forEach(node=>node.remove());
      plan.replaceChildren();
      if (hostView) add(plan,'p',device.summary);
      if (reason) {
        add(plan,'strong','No direct connection');
        add(plan,'p',reason,'caution');
      } else {
        const id=hostView ? other.id : item.id;
        if (inputs) {
          const source = add(add(plan,'label','Power source'),'select');
          for (const [key,name] of Object.entries(inputs)) add(source,'option',name).value=key;
          source.value=input;
          source.onchange=()=>{
            input=source.value;
            setMode(true);
            render();
            plan.querySelector('select').focus({preventScroll:true});
          };
        }
        const pages=WiringDiagrams.build(id,host,device,connection);
        showDrawings(el,pages,id+'-'+(hostView?item.id:other.id)+(input?'-'+input:''),active,setMode);
        const open=add(plan,'button','View wiring diagram'+(pages.length>1?' · '+pages.length+' steps':''),'btn show-circuit');
        open.onclick=()=>el.querySelector('.circuit-tabs button:last-child').click();
        const supply = add(plan,'p',null,'supply');
        add(supply,'strong',host.name+' power');
        add(supply,'span',powerInput || host.supply+' via '+host.usb);
        if (!hostView && host.pi) add(plan,'p',host.summary,'pin-note');
        add(plan,'p','Disconnect power before wiring. '+(caution || 'These pin assignments are for one device at a time.'),caution?'caution':'pin-note');
        for (const {left,right,rows} of blocks) {
          const table = add(plan,'table',null,'diagram');
          table.setAttribute('aria-label',left+' to '+right);
          const header = table.createTHead().insertRow();
          add(header,'th',left).scope = 'col';
          add(header,'th',right).scope = 'col';
          const body = table.createTBody();
          for (const [from,to,kind] of rows) {
            const tr = body.insertRow();
            tr.className = kind;
            const start = tr.insertCell();
            add(start,'span',from);
            add(start,'i').setAttribute('aria-hidden','true');
            tr.insertCell().textContent = to;
          }
        }
        add(plan,'h4','Setup & first test');
        const list = add(plan,'ol');
        for (const step of steps) add(list,'li',step);
        if (example) {
          add(plan,'h4',example.title);
          add(plan,'pre',example.code);
        }
      }
      const links = add(plan,'div',null,'references');
      add(links,'a','View '+other.name).href = other.href+'&connect='+item.id+(input?'&input='+input:'');
      for (const [text,url] of [...host.docs,...docs]) {
        const link = add(links,'a',text);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
      }
    }
    const initial = hostView ? 'electronics_mpu6050_gy521_compact' : item.wiring.preferred || 'electronics_raspberry_pi_4b';
    if (!choices.length) return;
    select.value = [selected,initial,choices[0].id].find(id=>choices.some(entry=>entry.id===id));
    if(new URLSearchParams(location.hash.slice(1)).get('preview')==='3d') active=false;
    select.onchange = () => {
      if (hostView) input=null;
      setMode(true);
      render();
    };
    render();
    el.querySelector('.extra').before(section);
  }

  function instrumentSelector(row) {
    const {item,el,view} = row;
    const json = el.querySelector('.references a[href$="/model.json"]');
    const originalURL = json.href;
    let alternateURL;
    function group(label, choices, select) {
      const container = document.createElement('div');
      container.className = 'instrument';
      container.setAttribute('role','group');
      container.setAttribute('aria-label',label);
      if (label === 'LiDAR') add(container,'strong',label);
      const buttons = choices.map(([value,title]) => {
        const button = add(container,'button',title);
        button.type = 'button';
        button.onclick = () => {
          select(value);
          updateURL(true);
        };
        return [button,value];
      });
      el.querySelector('.model-actions').before(container);
      return value => buttons.forEach(([button,v]) => button.setAttribute('aria-pressed',v === value));
    }
    const panelButtons = group('Instrument panel',[[false,'OLED display'],[true,'Blank plate']],
      blank => row.selectPlate(blank,row.lidar));
    const lidarButtons = item.lidar && group('LiDAR',
      [['both','Both'],['front','Front'],['rear','Rear'],['none','None']],
      mode => row.selectPlate(row.blank,mode));
    row.selectPlate = (blank,mode) => {
      if (!Object.hasOwn(item.lidar || {},mode)) mode = 'both';
      if (row.blank === blank && row.lidar === mode) return;
      row.blank = blank;
      row.lidar = mode;
      panelButtons(blank);
      lidarButtons?.(mode);
      const build = item.lidar?.[mode] || item;
      const selected = blank ? build.blank : build;
      row.item = selected === item ? item : {...item,...selected};
      const file = row.item.files.json;
      if (alternateURL) URL.revokeObjectURL(alternateURL);
      alternateURL = selected === item ? null :
        URL.createObjectURL(new Blob([JSON.stringify(file.json,null,2)],{type:'application/json'}));
      json.href = alternateURL || originalURL;
      el.querySelector('.size').textContent = row.item.spec;
      el.querySelector('.comment').textContent = row.item.description;
      el.querySelector('.show-parts').remove();
      el.querySelector('.parts-list').remove();
      row.highlight = addPartsList(el,row.item.bill);
      view.select(file,'json');
    };
    row.blank = false;
    row.lidar = 'both';
    panelButtons(false);
    lidarButtons?.('both');
  }

  const animations = {
    'robot-stride':{label:'Walk',motion:strideMotion,period:1600,ramp:450},
    'robot-duo':{label:'Walk',motion:duoMotion,period:3200,ramp:800},
    'feetech-st3215':{label:'Swing',motion:feetechJointMotion,period:3600},
    'robot-twin-gripper':{label:'Grip',motion:twinGripperMotion,period:3200}
  };

  function createCard(item, index) {
    const el = $('#row').content.firstElementChild.cloneNode(true);
    el.querySelector('h2 button').textContent = item.name;
    el.querySelector('.size').textContent = item.spec;
    el.querySelector('.specs').hidden = !item.spec;
    el.querySelector('.comment').textContent = item.wiring?.summary || item.description || '…';
    const extra = el.querySelector('.extra');
    if (item.wiring) {
      const button = document.createElement('button');
      button.className = 'btn open-wiring';
      button.textContent = 'Wiring';
      const type = document.createElement('span');
      type.textContent = item.wiring.type;
      button.append(type);
      button.onclick = () => {
        el.querySelector('.expand').click();
        el.querySelector('.show-circuit')?.click();
        el.querySelector('.wiring select')?.focus({preventScroll:true});
      };
      extra.before(button);
      const description = document.createElement('p');
      description.textContent = item.description;
      extra.append(description);
    }
    for (const text of item.details || []) {
      const p = document.createElement('p');
      p.textContent = text;
      extra.append(p);
    }
    const links = el.querySelector('.references');
    const related = document.createElement('nav');
    related.className = 'references related';
    related.setAttribute('aria-label','Related components');
    for (const [title, href] of item.links || []) {
      const link = document.createElement('a');
      link.textContent = title;
      link.href = href;
      if (href.startsWith('#')) {
        related.append(link);
      } else {
        link.target = '_blank';
        link.rel = 'noopener';
        links.append(link);
      }
    }
    if (related.childElementCount) el.querySelector('.note').after(related);
    const panel = el.querySelector('.panel');
    if (item.files.obj?.discs) {
      const options = add(el.querySelector('.details'),'div',null,'instrument disc-controls');
      options.setAttribute('role','group');
      options.setAttribute('aria-label','Servo preview');
      add(options,'button','Show rear','flip-servo').disabled = true;
      add(options,'button','Hide discs','hide-discs').disabled = true;
    }
    const animation = animations[item.id];
    if (item.assembly) {
      const tools = $('#assembly-views').content.firstElementChild.cloneNode(true);
      const lid = tools.querySelector('.lid-toggle');
      const {cover} = item.files.json;
      if (cover) lid.textContent = 'Open ' + cover.label;
      else lid.remove();
      if (animation) {
        const play = document.createElement('button');
        play.className = 'btn motion-toggle '+animation.label.toLowerCase()+'-toggle';
        play.textContent = animation.label;
        play.setAttribute('aria-pressed','false');
        tools.prepend(play);
      }
      panel.append(tools);
    }
    if (item.files.json?.cover?.rat) {
      const drive = document.createElement('button');
      drive.className = 'btn drive-toggle';
      drive.textContent = 'Motor mount';
      drive.disabled = true;
      drive.setAttribute('aria-pressed','false');
      const walls = drive.cloneNode();
      walls.className = 'btn wall-toggle';
      walls.textContent = 'Wall screws';
      el.querySelector('.model-actions').prepend(walls,drive);
      const slider = document.createElement('label');
      slider.className = 'drive-spacing';
      slider.hidden = true;
      slider.innerHTML = 'Fitted <input type="range" min="0" max="100" value="100" aria-label="Separate motor mounting parts"> Exploded';
      panel.append(slider);
    }
    panel.querySelector('.index').textContent = String(index+1).padStart(2,'0');
    const copy = $('.filters .copy-link').cloneNode(true);
    copy.onclick = copyLink;
    panel.append(copy);
    const view = DeckViewer.create(panel, (file,text) => setupComment(el,file,text), download, animation);
    const row = {el, item, view};
    const insert = el.querySelector('.insert-item');
    insert.setAttribute('aria-label','Add ' + item.name);
    insert.onclick = () => picker.add(item);
    if (item.bill) row.highlight = addPartsList(el, item.bill);
    if (item.blank) instrumentSelector(row);
    if (item.assembly) {
      const edit = el.querySelector('.edit-model');
      el.querySelector('.model-actions').hidden = false;
      edit.onclick = () => {
        displayDetail(row,true);
        updateURL();
      };
    }
    const expand = el.querySelector('.expand');
    expand.onclick = () => {
      if (picker.active()) return picker.preview(row);
      if (expanded) return closeDetail();
      if (item.section) helperOrigin = {hash:location.hash, scroll:window.scrollY};
      displayDetail(row);
      updateURL();
    };
    el.querySelector('h2 button').onclick = () => expand.click();
    if (item.section) {
      el.classList.add('helper-card');
      el.dataset.catalog = item.section;
      const label = document.createElement('span');
      label.textContent = 'Close';
      expand.append(label);
    }
    if (item.assembly || item.section) {
      el.classList.add('click-to-expand');
      setExpandButton(el,false);
      // Wait for a deliberate drag before passing movement to the canvas.
      // A drag or pinch can still produce a click when the pointer is released.
      let start;
      el.onpointerdown = e => {
        start = e.isPrimary && e.button === 0 && !el.matches('.expanded,.inspected')
          ? {x:e.clientX,y:e.clientY} : null;
      };
      el.addEventListener('pointermove', e => {
        if (!start) return;
        if (Math.hypot(e.clientX-start.x,e.clientY-start.y)>5) start = null;
        else if (e.target === panel.querySelector('canvas')) e.stopPropagation();
      }, true);
      el.onpointercancel = () => { start = null; };
      el.onclick = e => {
        if (el.matches('.expanded,.inspected') || e.target.closest('a,button,input,select,form')) return;
        if (e.detail && !start) return;
        expand.click();
      };
    }
    return row;
  }

  // Move the same card into the modal so its camera, drafts and loaded meshes
  // survive both directions. Keep a spacer in the grid to preserve scroll position.
  const spacer = document.createElement('div');
  function displayDetail(row, editing = false, connect) {
    if (expanded === row && !!stopEditing === editing) {
      if (row?.item.wiring) {
        row.el.querySelector('.wiring')?.remove();
        showWiring(row,connect);
      }
      return;
    }
    if (expanded) {
      picker.close();
      const wasEditing = !!stopEditing;
      stopEditing?.();
      stopEditing = null;
      expanded.stopInspecting?.();
      expanded.stopInspecting = null;
      const {el} = expanded;
      expanded.view.restoreAssembly();
      detail.close();
      el.querySelectorAll('.circuit,.circuit-tabs').forEach(node=>node.remove());
      el.querySelector('.wiring')?.remove();
      el.classList.remove('expanded');
      spacer.replaceWith(el);
      setExpandButton(el,false);
      el.querySelector(wasEditing ? '.edit-model' : '.expand').focus({preventScroll:true});
    }
    expanded = row;
    if (!row) {
      helperOrigin = null;
      return;
    }
    const {el,item,view} = row;
    // Keep even a partly visible card in place when opening from the grid.
    if (!el.classList.contains('click-to-expand')) el.scrollIntoView({block:'nearest'});
    spacer.style.height = el.offsetHeight + 'px';
    el.replaceWith(spacer);
    el.classList.add('expanded');
    if (item.wiring) showWiring(row,connect);
    setExpandButton(el,true);
    detail.setAttribute('aria-label',item.name);
    detail.append(el);
    detail.showModal();
    el.querySelector('.info').scrollTop = 0;
    if (editing) {
      stopEditing = DeckEditor.open(row,picker.open,download,closeDetail);
    } else if (item.bill) {
      row.stopInspecting = view.inspect(id => row.highlight(id));
    }
    view.focus();
    view.redraw();
  }

  function setExpandButton(el, open) {
    if (el.classList.contains('click-to-expand')) {
      el.querySelector('canvas').title = open ? 'Drag to rotate · Scroll to zoom · Double-click to reset'
        : 'Click to expand · Drag to rotate';
    }
    const button = el.querySelector('.expand');
    const helper = open && el.classList.contains('helper-card');
    button.title = helper ? 'Close and return to ' + catalogs[el.dataset.catalog].label : open ? 'Exit expanded view' : 'Expand view';
    el.querySelector('h2 button').title = button.title;
    button.setAttribute('aria-label',button.title);
    button.querySelector('path').setAttribute('d',helper ? 'M6 6 18 18M6 18 18 6' : open ?
      'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  }

  function closeDetail() {
    if (history.state?.expanded) return history.back();
    // A related helper or controller link has its own hash without the grid filters.
    if (helperOrigin) {
      const {hash,scroll} = helperOrigin;
      history.replaceState(null,'',hash);
      restoreNavigation();
      window.scrollTo(0,scroll);
      return;
    }
    displayDetail(null);
    updateURL(true);
  }
  detail.oncancel = event => {
    event.preventDefault();
    closeDetail();
  };

  // Every library keeps its own search, format and facet selection in its link.
  function gridParams() {
    const params = new URLSearchParams({view:section});
    if (format && format !== library.formats[0]) params.set('format',format);
    for (const [group, facet] of facets) {
      if (facet.input.checked) params.append('type',group);
    }
    if (query.value) params.set('q',query.value);
    for (const link of document.querySelectorAll('[data-view]')) {
      if (link.dataset.view === section) link.hash = params.toString();
    }
    return params;
  }

  function updateURL(replace = false) {
    const params = gridParams();
    if (expanded) params.set(library.param,expanded.item.id);
    if (expanded?.blank) params.set('panel','blank');
    if (expanded?.lidar && expanded.lidar !== 'both') params.set('lidar',expanded.lidar);
    if (stopEditing) params.set('edit','1');
    const url = new URL(location.href);
    url.hash = params.toString();
    if (url.href === location.href) return;
    if (replace) history.replaceState(null,'',url);
    else history.pushState({expanded:!!expanded},'',url);
  }

  function showSection(key) {
    if (section === key) return;
    displayDetail(null);
    section = key;
    library = catalogs[key];
    const title = library.noun + ' Library';
    for (const link of document.querySelectorAll('.sections a')) {
      if (link.dataset.view === key) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    window.scrollTo(0,0);
    $('#page-title').textContent = title;
    document.title = 'Deck2000 · ' + title;
    $('#count').hidden = false;
    for (const intro of document.querySelectorAll('.library-intro [data-intro]')) {
      intro.hidden = intro.dataset.intro !== key;
    }
    query.placeholder = 'Search ' + library.key + '…';
    query.setAttribute('aria-label','Search ' + library.key);
    $('.facets').setAttribute('aria-label',library.noun + ' filters');
    for (const label of document.querySelectorAll('.type-label')) label.textContent = library.noun + ' types';
    list.setAttribute('aria-label',library.label);
    library.rows ??= library.entries.map(createCard);
    rows = library.rows;
    list.replaceChildren(...rows.map(row => row.el));
    buildFormats();
    buildFacets(rows,types,facets,list);
    $('#facet-toggle').setAttribute('aria-expanded','false');
  }

  function restoreNavigation() {
    let params = new URLSearchParams(location.hash.slice(1));
    editingSearch = false;
    // Keep old editor bookmarks working without a second model library.
    if (params.get('view') === 'editor') {
      params.set('view','models');
      if (params.get('model')) params.set('edit','1');
      history.replaceState(history.state,'','#' + params);
    }
    let key = params.get('view');
    if (key === 'helpers') key = 'construction';
    const target = params.has('part') ? 'part' : 'model';
    const oldPart = params.get(target);
    // Older USB socket bookmarks used a part ID, before the move to Electronics.
    const socket = catalogs.electronics.helperAliases.get(oldPart);
    if ((!key || key === 'parts') && socket === 'electronics_usb_a_2_wire') {
      key = 'electronics';
      params.delete(target);
      params.set('view',key);
      params.set('helper',socket);
      history.replaceState(history.state,'','#' + params);
    }
    const replacement = (!key || key === 'parts') && catalogs.parts.partReplacements.get(oldPart);
    if (replacement) {
      params.set(target,replacement.id);
      if (params.get('q') === oldPart) params.set('q',replacement.id);
      history.replaceState(history.state,'','#' + params);
    }
    // Older Parts links omitted the view and used "model" for a part ID.
    if (!key) {
      const model = params.get('model');
      const legacyPart = partsById.has(model);
      const legacyFilter = !model && ['format','type','q'].some(name => params.has(name));
      if (params.has('part') || legacyPart || legacyFilter) key = 'parts';
    }
    // A saved part URL can still carry the facet that used to contain it.
    if (key === 'parts' && params.has('type')) {
      const filters = new Set(params.getAll('type'));
      const chick = filters.delete('chick');
      const part = partsById.get(params.get(target));
      if (chick || (part && !part.groups.some(group => filters.has(group)))) {
        if (chick && !filters.size && !params.has('q') && !oldPart) params.set('q','PIP · Chick');
        if (!chick) filters.clear();
        filters.add(part?.group || 'custom');
        params.delete('type');
        for (const group of filters) params.append('type',group);
        history.replaceState(history.state,'','#' + params);
      }
    }
    const aliases = catalogs[key]?.helperAliases;
    if (aliases) {
      const canonical = new URLSearchParams();
      const helper = params.get('helper');
      const id = aliases.get(helper) || helper;
      const entry = references.get(id);
      const filters = params.getAll('type');
      // Bookmarked helper cards and filtered grids predate the split.
      if (entry) key = entry.section;
      else if (key === 'construction' && filters.length && filters.every(type => electronicGroups.has(type))) {
        key = 'electronics';
      }
      // Old detail links may filter by the ID prefix or the previous Power category.
      const prefix = id?.split('_')[0];
      const oldGroup = entry && !filters.includes(entry.group) &&
        (entry.group === 'connector' && !filters.includes(prefix) ? 'power' : prefix);
      const oldTypes = new Map([['insert','screw'],['wheel','moving-parts'],['audio','emitter']]);
      for (const [name,value] of params) {
        if (name === 'format') continue;
        if (name === 'view') {
          canonical.set('view',key);
          continue;
        }
        const alias = ['type','helper','q','connect'].includes(name) && aliases.get(value);
        let next = (name === 'type' && oldTypes.get(value)) || alias || value;
        if (name === 'type') {
          if (next === oldGroup) next = entry.group;
          if (electronicGroups.has(next) !== (key === 'electronics')) continue;
        }
        canonical.append(name,next);
      }
      if (canonical.toString() !== params.toString()) {
        history.replaceState(history.state,'','#' + canonical);
        params = canonical;
      }
    }
    showSection(Object.hasOwn(catalogs,key) ? key : defaultSection);
    const groups = new Set(params.getAll('type'));
    for (const [group, facet] of facets) facet.input.checked = groups.has(group);
    query.value = params.get('q') || '';
    const next = params.get('format');
    selectFormat(library.formats.includes(next) ? next : library.formats[0]);
    filter();
    gridParams();
    const id = [library.param,...library.aliases].map(key => params.get(key)).find(Boolean);
    const row = rows.find(row => row.item.id === id && !row.el.hidden) || null;
    if (row?.item.section && !expanded) row.el.scrollIntoView({block:'nearest'});
    if (row?.selectPlate) {
      const blank = params.get('panel') === 'blank';
      const mode = params.get('lidar') || 'both';
      if (stopEditing && expanded === row && (row.blank !== blank || row.lidar !== mode)) displayDetail(null);
      row.selectPlate(blank,mode);
    }
    displayDetail(row,!!row?.item.assembly && params.get('edit') === '1',params.get('connect'));
    if (replacement) notify(replacement.message);
  }

  async function copyLink() {
    const link = new URL(location.href);
    if (!link.hash) link.hash = 'view=' + defaultSection;
    try {
      await navigator.clipboard.writeText(link.href);
      notify(location.protocol === 'file:' ?
        'Local link copied. On another computer, paste it into any library search box.' : 'Link copied.');
    } catch {
      window.prompt('Copy this link',link.href);
    }
  }
  $('.filters .copy-link').onclick = copyLink;

  // A recipient's checkout may be in a different folder. Only use the fragment,
  // never open a pasted file path or navigate to another site.
  query.onpaste = event => {
    const text = event.clipboardData.getData('text/plain').trim();
    if (!/^(?:file:.*\/)?index\.html#/i.test(text)) return;
    const fragment = text.slice(text.indexOf('#') + 1);
    const params = new URLSearchParams(fragment);
    if (!['view','format','type','q',...Object.values(catalogs).map(c => c.param)].some(key => params.has(key))) return;
    event.preventDefault();
    location.hash = fragment;
  };

  function changeTypes() {
    filter();
    updateURL();
    if (list.getBoundingClientRect().top < 0) window.scrollTo(0,0);
  }
  function clearTypes() {
    for (const {input} of facets.values()) input.checked = false;
    changeTypes();
  }
  const facetToggle = $('#facet-toggle');
  facetToggle.onclick = () => facetToggle.setAttribute('aria-expanded',facetToggle.getAttribute('aria-expanded') !== 'true');
  $('#format').onchange = e => {
    // Keep the same card in view when switching formats changes its height.
    const anchor = rows.find(row => !row.el.hidden && row.el.getBoundingClientRect().bottom > 0);
    const before = anchor?.el.getBoundingClientRect();
    selectFormat(e.target.value);
    filter();
    if (anchor && !anchor.el.hidden) {
      // If only the bottom of the card is visible, keep that edge on screen.
      const edge = before.top < 0 ? 'bottom' : 'top';
      window.scrollBy(0, anchor.el.getBoundingClientRect()[edge] - before[edge]);
    }
    updateURL();
  };
  // Keep a single history entry for each search, not one per keystroke.
  query.oninput = () => {
    filter();
    updateURL(editingSearch);
    editingSearch = true;
  };
  query.onblur = () => { editingSearch = false; };
  types.onchange = changeTypes;
  $('#all').onclick = clearTypes;
  $('#clear').onclick = () => {
    query.value = '';
    clearTypes();
  };
  document.addEventListener('keydown', e => {
    if (library && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches('input,select') && !$('.expanded')) {
      e.preventDefault();
      query.focus();
    }
  });

  function download(file) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file.blob);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  // Edit only the leading comment. Keep the BOM, line endings and all remaining bytes.
  function commentLine(text) {
    const first = text.match(/^([ \t]*#[ \t]?)([^\r\n]*)/);
    return {prefix:first?.[1] ?? '# ', value:first?.[2] ?? '', length:first?.[0].length ?? 0};
  }
  async function updatedOBJ(blob, value) {
    const text = await blob.text();
    const line = commentLine(text);
    const bytes = new Uint8Array(await blob.slice(0,3).arrayBuffer());
    const bom = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
    const offset = bom + new TextEncoder().encode(text.slice(0, line.length)).length;
    const separator = line.length ? '' : (text.match(/\r\n?|\n/)?.[0] || '\n');
    return new Blob([blob.slice(0,bom), line.prefix, value, separator, blob.slice(offset)], {type:'text/plain'});
  }

  function setupComment(el, file, text) {
    const comment = el.querySelector('.comment'), edit = el.querySelector('.edit');
    const form = el.querySelector('form'), input = form.querySelector('input');
    const submit = form.querySelector('[type=submit]'), cancel = form.querySelector('.cancel');
    let value = commentLine(text).value;
    function showEditor(open) {
      comment.textContent = value || 'No comment';
      comment.title = value;
      edit.hidden = comment.hidden = open;
      form.hidden = !open;
      if (open) {
        input.value = value;
        input.select();
      }
    }
    showEditor(false);
    edit.disabled = false;
    edit.onclick = () => showEditor(true);
    cancel.onclick = () => showEditor(false);
    input.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); cancel.click(); } };
    submit.textContent = window.showSaveFilePicker ? 'Save OBJ as…' : 'Download OBJ';
    form.onsubmit = async e => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = cancel.disabled = input.disabled = true;
      try {
        const handle = window.showSaveFilePicker && await window.showSaveFilePicker({
          suggestedName:file.name,
          types:[{description:'Wavefront OBJ', accept:{'text/plain':['.obj']}}]
        });
        const next = await updatedOBJ(file.blob, input.value);
        if (handle) {
          const current = await handle.getFile();
          if (current.size && (current.size !== file.blob.size || await current.text() !== await file.blob.text())) {
            notify('This file differs from the preview. Save a new copy to keep both versions.');
            return;
          }
          const stream = await handle.createWritable();
          await stream.write(next);
          await stream.close();
          notify('Saved ' + handle.name + '.');
        } else {
          download({name:file.name, blob:next});
          notify('Downloaded the edited OBJ file. The original is unchanged.');
        }
        file.blob = next;
        value = input.value;
        showEditor(false);
      } catch (error) {
        if (error.name !== 'AbortError') notify('Could not save the file. Check your write permissions.');
      } finally {
        submit.disabled = cancel.disabled = input.disabled = false;
      }
    };
  }

  restoreNavigation();
  window.addEventListener('hashchange',restoreNavigation);
}
