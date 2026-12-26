'use strict';

// Shared by the circuit editor and Code Studio. Rendering reads immutable
// worker snapshots. It never advances a peripheral or fetches fonts/images.
function DeckInterfaceView(add,shape,send) {
  let views=[],boards=new Map();
  const hex=(v,n=2)=>v.toString(16).toUpperCase().padStart(n,'0');
  const label=(node,text)=>{if (node.textContent!==text) node.textContent=text;};
  function figure(box,name) {
    const node=add(box,'figure','sim-display sim-output');
    add(node,'figcaption','',name);
    return node;
  }
  function textFace(node,device,lcd) {
    const svg=shape(node,'svg',{viewBox:'0 0 240 64',class:'sim-face','aria-label':device.id});
    shape(svg,'rect',{width:240,height:64,rx:4,fill:lcd?'#1236a3':'#101d2d'});
    const lines=Array.from({length:2},(_,i)=>shape(svg,'text',{x:22,y:26+24*i,fill:lcd?'#f0fcff':'#8de1e0',
      'font-size':20,'font-family':'monospace','xml:space':'preserve'}));
    return sample=>{
      const display=sample?.displays?.find(d=>d.id===device.id);
      const text=display?.lines[0]||'';
      lines.forEach((line,i)=>label(line,!display?.on?'':lcd?display.lines[i]:text.slice(i*16,16+i*16)));
    };
  }
  function clockFace(node) {
    const svg=shape(node,'svg',{viewBox:'0 0 216 72',class:'sim-face','aria-label':'Four digits and colon'});
    shape(svg,'rect',{width:216,height:72,rx:7,fill:'#201d23'});
    const shapes=['M6 0H28','M32 4V24','M32 32V52','M28 56H6','M2 52V32','M2 24V4','M6 28H28'];
    const digits=[16,62,120,166].map(x=>shapes.map(d=>shape(svg,'path',{d,transform:'translate('+x+' 8)',
      'stroke-linecap':'round','stroke-width':5,fill:'none'})));
    const colon=[25,47].map(cy=>shape(svg,'circle',{cx:108,cy,r:3}));
    const masks=[63,6,91,79,102,109,125,7,127,111];
    return sample=>{
      const d=sample?.visual?.digits;
      const lit='rgb('+(148+15*(d?.brightness||0))+',56,47)',off='#43292d';
      digits.forEach((segs,i)=>{
        const c=d?.value[i],mask=c==='-'?64:masks[c]||0;
        segs.forEach((path,j)=>path.setAttribute('stroke',d?.on && (mask&(1<<j))?lit:off));
      });
      colon.forEach(p=>p.setAttribute('fill',d?.on && d.colon?lit:off));
      svg.setAttribute('aria-label',d?.on?d.value.slice(0,2)+(d.colon?':':' ')+d.value.slice(2):'Display off');
    };
  }
  function pixelFace(node,{rows,cols}) {
    const svg=shape(node,'svg',{viewBox:'0 0 '+cols*10+' '+rows*10,class:'sim-face','aria-label':rows+' × '+cols+' RGB panel'});
    shape(svg,'rect',{width:cols*10,height:rows*10,rx:3,fill:'#101a24'});
    const dots=Array.from({length:rows*cols},(_,i)=>{
      const row=Math.floor(i/cols),col=row%2?cols-1-i%cols:i%cols;
      const dot=shape(svg,'rect',{x:col*10+1.4,y:row*10+1.4,width:7.2,height:7.2,rx:1.6});
      shape(dot,'title',{}).textContent='Pixel '+i;
      return dot;
    });
    let last;
    return sample=>{
      const p=sample?.visual?.pixels;
      if (last!==undefined && last===(p?.frames??-1)) return;
      last=p?.frames??-1;
      dots.forEach((d,i)=>{
        const rgb=Array.from(p?.rgb.slice(i*3,i*3+3)||[0,0,0]);
        d.setAttribute('fill',rgb.some(Boolean)?'rgb('+rgb.map(v=>Math.round(255*Math.pow(v/255,.38))).join(',')+')':'#2b3844');
      });
    };
  }
  function panelFace(node,id) {
    const canvas=add(node,'canvas','sim-face');
    canvas.width=canvas.height=240;
    canvas.setAttribute('aria-label','ST7789 · 240 × 240 RGB565');
    const ctx=canvas.getContext?.('2d'),img=ctx?.createImageData(240,240);
    const status=add(node,'figcaption');
    let last;
    return sample=>{
      const screen=sample?.visual?.tft,version=screen?2*screen.frames+Number(screen.on):-1;
      if (last===version) return;
      last=version;
      label(status,(screen?.on?'On':'Off')+' · '+(screen?.frames||0)+' transfers');
      if (!img) return;
      for (let i=0;i<57600;i++) {
        const c=screen?.on?screen.ram[i]:0;
        img.data[4*i]=(c>>11)*255/31;
        img.data[4*i+1]=(c>>5&63)*255/63;
        img.data[4*i+2]=(c&31)*255/31;
        img.data[4*i+3]=255;
      }
      ctx.putImageData(img,0,0);
      boards.get(id).url=canvas.toDataURL();
    };
  }
  function monitor(box,{uart,tx,rx},labels) {
    if (uart) {
      const gps=uart.kind==='gnss';
      const node=figure(box,gps?'L76K · virtual GNSS':'MP3-TF-16P · silent command monitor');
      add(node,'figcaption','','9600 8N1 · RX '+labels[uart.rx.pin]+' · TX '+labels[uart.tx.pin]);
      const status=add(node,'output'),details=add(node,'p');
      if (gps) {
        const pair=add(node,'div','sim-pair');
        const fields=['Latitude','Longitude'].map((name,i)=>{
          const field=add(add(pair,'label','',name),'input');
          Object.assign(field,{type:'number',step:'0.00001',min:i?-179:-89,max:i?179:89,value:i?'13.405':'52.52'});
          return field;
        });
        const fix=add(add(node,'label','sim-fault','Position fix'),'input');
        fix.type='checkbox';fix.checked=true;
        const apply=add(node,'button','btn','Apply position');
        const error=add(node,'p');
        apply.onclick=()=>{
          const [lat,lon]=fields.map(f=>f.value.trim()?Number(f.value):NaN);
          if (!Number.isFinite(lat) || Math.abs(lat)>89 || !Number.isFinite(lon) || Math.abs(lon)>179)
            return label(error,'Use latitude ±89° and longitude ±179°.');
          label(error,'');
          send('trigger',{io:{lat,lon,fix:fix.checked}});
        };
        views.push((s,disabled,replay)=>{
          for (const f of [...fields,fix,apply]) f.disabled=disabled;
          if (!s || replay) {
            const p=s?.comm?.uart.position;
            fields[0].value=String(p?.lat??52.52);fields[1].value=String(p?.lon??13.405);fix.checked=p?.fix??true;
          }
        });
      }
      views.push(s=>{
        const u=s?.comm?.uart;
        label(status,gps?(u?.message||'Waiting for GGA'):
          (u?.message||'Waiting for commands')+' · '+(u?.track||'No track')+' · Volume '+(u?.volume??'—')+'/30');
        label(details,gps?(u?.received||0)+' bytes · '+(u?.overruns||0)+' dropped':
          (uart.stereo?'PAM8403 · stereo':'Mono speaker')+' · '+(u?.sent||0)+' bytes · '+(u?.errors||0)+' errors\n'+
          (u?.bytes.map(n=>hex(n)).join(' ')||''));
      });
    }
    for (const [k,d] of [['tx',tx],['rx',rx]]) if (d) {
      const node=figure(box,'433 MHz · '+(k==='rx'?'Receiver':'Transmitter')+' · '+labels[d.data.pin]);
      const value=add(node,'output');
      add(node,'figcaption','','Virtual OOK · 12 preamble pulses and 16 data bits');
      const detail=add(node,'p');
      if (k==='rx') {
        const field=add(add(node,'label','','Test word · hexadecimal'),'input');
        field.value='D2A5';field.maxLength=4;
        const button=add(node,'button','btn','Send test burst');
        const error=add(node,'p');
        button.onclick=()=>{
          if (!/^[\da-f]{1,4}$/i.test(field.value)) return label(error,'Use 1–4 hexadecimal digits.');
          label(error,'');send('trigger',{io:{word:parseInt(field.value,16)}});
        };
        views.push((s,disabled,replay)=>{
          field.disabled=disabled;button.disabled=disabled || !!s?.comm.busy;
          if (replay && s?.comm.rx.word!=null) field.value=hex(s.comm.rx.word,4);
        });
      }
      views.push(s=>{
        const m=s?.comm?.[k];
        label(value,m?.word==null?'Waiting for a burst':'0x'+hex(m.word,4)+' · '+m.count+(k==='rx'?' received':' sent'));
        label(detail,'DATA '+(m?.high?'HIGH':'LOW')+' · Last pulse '+(m?.width||0)+' µs');
      });
    }
  }
  function setup(box,r) {
    views=[];boards=new Map();
    const io=r.io||{};
    monitor(box,io,r.labels);
    for (const [kind,title] of [['lcd','Grove 16 × 2 · 0x3E'],['cyd','ESP32 display · 0x42 · text firmware'],
        ['tft','ST7789 · 240 × 240'],['pixels','WS2812B · serpentine preview'],['digits','TM1637 · four digits']]) {
      const d=io[kind];
      if (!d) continue;
      const node=figure(box,title);
      if (kind==='digits') views.push(clockFace(node));
      if (kind==='lcd'||kind==='cyd') views.push(textFace(node,d,kind==='lcd'));
      if (kind==='lcd') boards.set(d.id,{box:[24,72,145,38],make:n=>textFace(n,d,true)});
      if (kind==='pixels') {
        const wide=d.rows!==d.cols;
        boards.set(d.id,{box:wide?[8,104,178,50]:[8,40,178,178],make:n=>pixelFace(n,d)});
        views.push(pixelFace(node,d));
        const count=add(node,'figcaption');
        views.push(s=>label(count,d.cols+' × '+d.rows+' · '+(s?.visual?.pixels.frames||0)+' frames · brightness enhanced'));
      }
      if (kind==='tft') {
        boards.set(d.id,{box:[12,43,168,168]});
        views.push(panelFace(node,d.id));
      }
    }
    if (r.i2c) {
      const log=add(box,'details','sim-transfers');
      add(log,'summary','','I²C transactions');
      const out=add(log,'pre');
      let latest;
      const render=()=>{
        if (!log.open) return;
        label(out,latest?.slice(-12).map(t=>{
          const bytes=(t.read?t.data:t.bytes)||[];
          return t.ms.toFixed(1)+' ms · 0x'+hex(t.address)+' '+(t.read?'R':'W')+' '+(t.ack?'ACK':'NACK')+
            '\n'+bytes.map(b=>hex(b)).join(' ');
        }).join('\n')||'Waiting for a transaction');
      };
      log.ontoggle=render;
      views.push(s=>{latest=s?.transactions;render();});
    }
  }
  function overlay(parent,id) {
    const b=boards.get(id);
    if (!b) return;
    const [x,y,width,height]=b.box;
    const node=shape(parent,b.make?'svg':'image',{x,y,width,height,'pointer-events':'none'});
    if (b.make) return {node,draw:b.make(node)};
    return {node,draw(){if (b.url && node.getAttribute('href')!==b.url) node.setAttribute('href',b.url);}};
  }
  return {setup,overlay,draw(...args){for (const f of views) f(...args);}};
}
