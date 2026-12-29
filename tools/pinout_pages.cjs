'use strict';
const specs = require('./pinouts.cjs');
const {drawPinout,groups} = require('./pinout_art.cjs');
const library = 'pinouts.html';
const pinID = n=>'pin-'+String(n).toLowerCase().replaceAll('.','-');
const cells = p=>[p.number,p.name,p.role,p.detail || p.pull || '—',p.note];
const referenceTitle=spec=>spec.connectors?.length ?
  (spec.layout==='paired'?'J8 pin reference':'Solder pads and screw terminals'):'Complete pin reference';
const headings = (row,escape)=>row.map(c=>'<th scope="col">'+escape(c)+'</th>').join('');

function reference(spec,escape) {
  const {pins,extra,columns,layout} = spec;
  const ref = n=>`<a href="#${pinID(n)}">${escape(n)}</a>`;
  function extraCell(value,i) {
    if (layout==='channels') return i===0 ? `<a href="#channel-${value}">${value}</a>` : ref(value);
    return i===0 ? ref(value) : escape(value);
  }
  return `<section id="reference"><h2>${referenceTitle(spec)}</h2>
<p>${escape(spec.guide)}</p>
<table id="pin-table-1"><thead><tr>${headings(columns,escape)}</tr></thead>
<tbody>${pins.map(p=>`<tr id="${pinID(p.number)}" data-group="${p.group}" data-alt="${escape((p.alt||[]).join(' '))}"${p.channel===undefined?'':' data-channel="'+p.channel+'"'}>
<td>${ref(p.number)}</td>${cells(p).slice(1).map((c,i)=>'<td data-label="'+escape(columns[i+1])+'">'+escape(c)+'</td>').join('')}</tr>`).join('\n')}</tbody></table>
</section>
<section id="alternates"><h2>${escape(extra.name)}</h2><p>${escape(extra.guide)}</p>
<div class="alt-scroll" role="region" aria-label="${escape(extra.name)}" tabindex="0"><table id="pin-table-2"><thead><tr>${headings(extra.rows[0],escape)}</tr></thead>
<tbody>${extra.rows.slice(1).map(row=>`<tr${layout==='channels'?' id="channel-'+row[0]+'"':''}>${row.map((t,i)=>'<td>'+extraCell(t,i)+'</td>').join('')}</tr>`).join('\n')}</tbody></table></div></section>`;
}

// Expose real connector groups without conflating them with signal functions.
// Reuse the reading order of the drawing, including backwards-numbered rows.
function contactBanks(spec) {
  const {layout,pins,sideCount}=spec;
  if (layout==='breakout' && spec.rows.length>1) return spec.rows;
  if (layout==='dual') return ['J1','J3'].map(title=>({title,row:pins.filter(p=>p.number.startsWith(title+'.'))}));
  if (layout==='edges' && spec.banks.length) return [
    ...spec.legends.map((title,i)=>({title,row:pins.slice(i*sideCount,(i+1)*sideCount)})),
    ...spec.banks.map(b=>({title:b.title.split(' · ')[0],row:b.rows.flat()}))
  ];
  if (layout==='channels') return [
    {title:'L header',row:pins.slice(0,6)},{title:'R header',row:pins.slice(6,12)},
    {title:'Power terminal',row:pins.slice(12,14)},{title:'Servo headers',row:pins.slice(14)}
  ];
  return [];
}

function socketMap({port,code,name,pins,guide,rows},index,escape,file) {
  const prefix='socket-'+port;
  const wide=pins.length>5, pitch=wide?46:110;
  const width=pitch*pins.length+20,height=wide?158:103;
  const contacts=pins.map(([label,group,note],i)=>{
    const x=10+(i+.5)*pitch;
    const position=wide?`translate(${x} 99) rotate(-90)`:`translate(${x} 70)`;
    const desc=escape(code+'.'+(i+1)+' · '+label+' · '+note);
    return `<a href="#${prefix}-${i+1}" aria-label="${desc}"><title>${desc}</title>
<rect x="${x-pitch/2+2}" y="10" width="${pitch-4}" height="${height-20}" rx="7" fill="${groups[group][1]}"/>
<circle cx="${x}" cy="32" r="15" fill="#fff"/><text x="${x}" y="38" fill="#182634">${i+1}</text>
<text transform="${position}" y="6" fill="#fff">${escape(label)}</text></a>`;
  }).join('');
  const drawing=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="${wide?'ribbon':'plug'}" role="group" aria-label="${escape(name)}" font-family="Arial, sans-serif" font-weight="600" font-size="17" text-anchor="middle" stroke="none">
<title>${escape(name)} · ${escape(code)}</title><desc>${escape(guide)}</desc>
<rect width="${width}" height="${height}" rx="10" fill="#182634"/>${contacts}</svg>`;
  // Embed a script-free download without links back into the HTML table.
  const standalone=drawing.replace(/<a href="[^"]+"/g,'<g').replaceAll('</a>','</g>');
  const download='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(standalone);
  return `<section class="socket-map" id="${prefix}">
<h2>${escape(name)} pinout</h2><p>${escape(guide)}</p>
<div class="alt-scroll" role="region" aria-label="${escape(name)} in pin number order" tabindex="0">${drawing}</div>
<div class="downloads"><a class="btn" download="${file.replace('.html','-'+port+'.svg')}" href="${download}">Download ${escape(code)} SVG</a></div>
<table id="pin-table-${index+3}"><thead><tr>${headings(rows[0],escape)}</tr></thead>
<tbody>${rows.slice(1).map(([id,label,note],i)=>`<tr id="${prefix}-${i+1}"><td><a href="#${prefix}-${i+1}">${escape(id)}</a></td><td>${escape(label)}</td><td>${escape(note)}</td></tr>`).join('\n')}</tbody></table>
<div class="downloads"><a class="btn" href="#${prefix}">Back to ${escape(code)}</a><a class="btn" href="#main-pinout">Main diagram</a></div>
</section>`;
}

function controls(spec,escape) {
  const {layout,filters}=spec;
  const banks=contactBanks(spec);
  const labels=layout==='paired'?'BCM':layout==='dual'?'GPIO':'Signal';
  const channel=layout==='channels'?`<select aria-label="Servo channel" class="channel-select"><option value="">All channels</option>
${spec.extra.rows.slice(1).map(([n])=>'<option value="'+n+'">Channel '+n+'</option>').join('')}</select>`:'';
  return `<div class="pin-tools" hidden>
<div class="pin-filters" role="group" aria-label="Highlight contacts">
<button id="all-pins" data-filter="all" aria-pressed="true">All</button>
${filters.map(id=>`<button id="${id}" data-filter="${id}" style="--signal:${groups[id][1]}" aria-pressed="false">${groups[id][0]}</button>`).join('')}
</div>
${banks.length?`<div class="pin-filters pin-banks" role="group" aria-label="Highlight connector">
${banks.map(({title,row},i)=>`<button id="bank-${i+1}" data-filter="bank-${i+1}" data-contacts="${row.map(p=>p.number).join(' ')}" aria-pressed="false">${escape(title)}</button>`).join('')}
</div>`:''}
<div class="pin-actions">
<input type="search" aria-label="Find a pin or signal" placeholder="${escape(spec.placeholder)}">
<select aria-label="Pin labels" class="pin-labels">${layout==='edges'?'<option value="both">Signal + function</option><option value="marking">Board markings</option>':
layout==='channels'?'<option value="both">Signal names</option><option value="number">Contact IDs</option><option value="role">Functions</option>':
`<option value="both">${labels} + function</option><option value="number">Physical + function</option><option value="bcm">${labels} + physical</option>`}</select>
${channel}
<button data-action="face" class="mobile-face">Show board</button>
<button data-action="rotate" aria-pressed="false">Rotate 180°</button>
<button data-action="out" aria-label="Zoom out">−</button><button data-action="in" aria-label="Zoom in">+</button>
<button data-action="reset">Reset</button>
</div></div>`;
}

function publishPinouts({entries,boardFor,article,navigation,output,image,escape,link,anchor,manual}) {
  const items = [];
  for (const [id,spec] of Object.entries(specs)) {
    const entry = entries[id];
    const file = entry.path.split('/')[1], path = 'pinouts/'+file;
    const diagram = 'pinouts/diagrams/'+file.replace(/\.html$/,'.svg');
    const {heading:headline,extra,layout,connectors=[]}=spec;
    entry.pinout = {path,diagram};
    items.push({name:headline,path,diagram,spec});
    output.set(diagram,drawPinout(spec,boardFor(id,spec),escape,false)+'\n');
    const pinout = {id,headline,diagram,sources:spec.sources,intro:spec.intro,
      tables:[[referenceTitle(spec),[spec.columns,...spec.pins.map(cells)]],[extra.name,extra.rows],...connectors.map(c=>[c.name+' pinout',c.rows])]
        .map(([name,rows])=>({name,text:rows.map(row=>row.join('\t')).join('\n')}))};
    const page = {path,pinout,title:spec.title,description:spec.description,
      shareImage:{file:image(id),alt:entry.name+' in 3D'},
      crumbs:[['Electronics','electronics.html'],['Pinouts',library]]};
    article(page,'electronics',navigation(id,path)+`
<h1>${escape(headline)}</h1>
<p>${escape(spec.intro)}</p>
${connectors.length?`<nav class="socket-links" aria-label="Connector pinouts">${connectors.map(c=>`<a class="btn" href="#socket-${c.port}">${escape(c.name)}</a>`).join('')}</nav>`:''}<div class="pin-workbench"${connectors.length?' id="main-pinout"':''} data-layout="${layout}">
${controls(spec,escape)}
<div class="pin-layout">
<div class="pin-viewport">${drawPinout(spec,boardFor(id,spec),escape,true)}</div>
<aside class="pin-detail" hidden>
<div aria-live="polite" aria-atomic="true" class="pin-readout"></div>
<div class="pin-related"></div>
<button class="btn" data-action="copy">Copy link</button>
</aside>
</div>
<div class="downloads">${link(path,diagram,'Download SVG',' class="btn primary" download')}<button class="btn" data-action="print" hidden>Print</button>
<a class="btn" href="#reference">Pin table</a><a class="btn" href="#alternates">${escape(extra.name)}</a>${manual.button(path,id)}</div>
</div>
<p class="notice"><strong>${escape(spec.warning)}</strong> ${escape(spec.safety)}</p>
${reference(spec,escape)}${connectors.map((c,i)=>socketMap(c,i,escape,file)).join('')}
<section><h2>Sources</h2><ul class="resources">${spec.sources.map(([label,url])=>'<li>'+anchor(url,label)+'</li>').join('')}</ul></section>`);
  }

  const page = {path:library,title:'Electronics Pinouts – Interactive Pin Reference | Deck2000',
    description:'Browse interactive pinouts for Deck2000 electronics. Locate individual contacts, compare signal functions and download printable SVG diagrams.',
    items,picture:image(Object.keys(specs)[0]),crumbs:[['Electronics','electronics.html']]};
  article(page,'electronics',`<nav class="object-nav" aria-label="Electronics"><a href="electronics.html">All electronics</a><a href="pinouts.html" aria-current="page">Pinouts</a></nav>
<h1>Electronics pinouts</h1>
<p>Explore one board at a time. Select a contact to see its function or highlight a whole interface.</p>
<input hidden id="pinout-search" type="search" placeholder="Search boards, signals or pins" aria-label="Search pinouts">
<div class="pin-cards">${items.map(({name,path,diagram,spec})=>`
<a class="still" href="${path}" data-search="${escape([...new Set([name,spec.header,...(spec.summary||[]),...spec.filters.map(id=>groups[id][0]),...(spec.connectors||[]).flatMap(c=>[c.name,c.code,...c.rows.slice(1).flatMap(([n,s])=>[n,s])]),...spec.pins.flatMap(p=>[p.number,p.name,p.role,...(p.alt||[])])])].join(' '))}">
<img src="${diagram}" alt="${escape(name)} diagram">
<strong>${escape(name)}</strong><span>${spec.pins.length+(spec.connectors||[]).reduce((n,c)=>n+c.pins.length,0)} contacts · ${escape(spec.header)}</span></a>`).join('')}</div>
<p id="no-pinouts" hidden>No matching pinouts.</p>`);
}
module.exports = {publishPinouts};
