// Contributor tool. Reuse the offline application data, including resolved
// fasteners, related parts, wiring exceptions and the exact SVG drawings.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const {publicName,slug} = require('./page_names.cjs');
const {objectTitle,collectionTitle,wiringTitle} = require('./page_titles.cjs');
const {collectionDescription,overviewDescription,viewerDescription,wiringDescription} = require('./page_descriptions.cjs');
const {createSchema,buildInstructions,codeExample} = require('./page_schema.cjs');
const {publishPinouts} = require('./pinout_pages.cjs');
const {categories,wiringCategories} = require('./categories.cjs');
const docs = path.join(__dirname,'../docs');
const read = file => fs.readFileSync(path.join(docs,file),'utf8');
const jointFields = prefix => read('../tools/workspace/joint-fields.html').trim().replaceAll('{{prefix}}',prefix);
const template = read('../tools/library.html').replace('{{JOINT_FIELDS}}',()=>jointFields('model'));
const {paths:menuPaths,markup:menuMarkup,repository} = require('../docs/lib/site-header.js');
const origin = 'https://'+read('CNAME').trim();
const identity = {
  path:'impressum.html',id:'michael-christen',name:'Michael Christen',
  profiles:{
    X:'https://x.com/orbiterlab',
    Mastodon:'https://sigmoid.social/@orbiterlab',
    YouTube:'https://www.youtube.com/@orbiterlab',
    Patreon:'https://www.patreon.com/orbiterlab'
  }
};
const {catalog,diagrams,boardFor,WiringArt,THREE,preparePart,partPreviewPose,componentPreviewPose,resourcePath,modelOptions,simulationLink} = vm.runInNewContext([
  ...['lib/three.min','lib/assembly','lib/mechanics','parts/catalog','components/catalog',
    'models/catalog','models/previews','lib/catalog','lib/wiring','lib/axial-resistor','lib/wiring-art',
    'lib/wiring-diagrams'].map(file=>read(file+'.js')),
  `({catalog:DeckCatalog.create({files:partCatalog,descriptions:partDescriptions,
    assemblies:modelCatalog,mechanics:mechanicsCatalog,variants:variantCatalog,
    references:helperCatalog,previews:modelPreviews,wiring:DeckWiring}),diagrams:WiringDiagrams,WiringArt,
    boardFor:(id,spec)=>spec.layout==='channels' ? WiringArt.drawing(spec.name) :
      id==='motor_n20_encoder' ? WiringArt.accessory('encoder',spec.name,true) :
      spec.layout==='breakout' ? WiringArt.module(id.replace(/^(electronics|display)_/,''),spec.name,true) :
      spec.layout==='single' ? WiringArt.module(id.replace(/^electronics_/,''),spec.name) :
      WiringArt.controller({...DeckWiring.profile(id),pinout:true}),
    THREE,preparePart,partPreviewPose,componentPreviewPose,resourcePath:DeckCatalog.resourcePath,modelOptions:DeckCatalog.modelOptions,
    simulationLink:DeckCatalog.simulationLink})`
].join('\n'));

const sections = {
  models:{path:menuPaths.models,heading:'Cyberdecks and robots',title:'3D Printable Cyberdecks & Robots – Models and Parts | Deck2000',
    description:'Explore 3D-printable cyberdecks and robots. Customize assemblies in your browser, download STL and OBJ files and follow build guides and wiring diagrams.'},
  parts:{path:menuPaths.parts,heading:'3D-printable parts',title:'3D Printable Parts & Mounts – STL and OBJ | Deck2000',
    description:'Download printable frames, servo mounts, brackets, panels and connectors. Check dimensions, matching electronics and example assemblies before printing.'},
  construction:{path:menuPaths.construction,title:'Mechanical Hardware & Aluminium Struts – 3D Models | Deck2000',
    description:'Check screws, bearings, aluminium profiles and moving parts against your design with 3D reference models, dimensions and supplier links.'},
  electronics:{path:menuPaths.electronics,title:'Electronics – 3D Models, Mounts & Wiring | Deck2000',
    description:'Explore controllers, sensors, motors and displays. Find wiring diagrams, printable mounts and reference geometry for robot and cyberdeck designs.'}
};
const guides = {
  chick:'Build the hopping mechanism, assemble the head and fit the rear cover. Check the power connections and choose display artwork for PIP.',
  'robot-duo':'Assemble the servo legs and removable electronics deck. Configure the Pico 2, test the sensors and tune the balance control for DUO.',
  'robot-stride':'Print and assemble four articulated legs, center the SG90 servos and test the diagonal gait with the Arduino sketch.',
  rat01:'Build the convertible RAT-01 rover. Fit the drive, lid locks, instrument panel and optional LiDAR modules, then pack the wheels for travel.',
  'rat01-mini':'Build the four-wheel RAT-01 Mini V2. Fit N20 motors, mount the ESP32-S3 and motor drivers and follow the wiring and service instructions.',
  'rat01-sprint':'Assemble the compact RAT-01 Sprint rover. Check the parts list, position the motor mounts and fit the instrument panel and front glide.'
};
const entries = {};
const output = new Map(), urls = new Set(), editors = new Set();
const home = sections.models.path;
const generated = '<!-- Generated by tools/generate_pages.cjs -->';
const htmlRoot = '<html lang="en" prefix="og: https://ogp.me/ns# article: https://ogp.me/ns/article#">';
const escape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const cardSummary = text => text.length<=160 ? text : text.slice(0,157).replace(/\s+\S*$/,'')+'…';
const prefix = file => '../'.repeat(file.split('/').length-1);
const image = id => 'previews/'+path.basename(entries[id].path,'.html')+'.webp';
const anchor = (href,label,attrs='') => `<a href="${escape(href)}"${attrs}>${escape(label)}</a>`;
const link = (dir,to,label,attrs) => anchor(prefix(dir)+to,label,attrs);
const group = (title,items) => items.length ? `<section><h2>${escape(title)}</h2>
<ul class="resources">${items.map(value=>'<li>'+value+'</li>').join('\n')}</ul></section>` : '';
const guideFile = id => entries[id].guide;
const entryLink = (dir,id) => link(dir,entries[id].path,entries[id].name);
const impressumLink = dir => link(dir,identity.path,'Impressum',' rel="author"');
const credit = dir => '© '+escape(identity.name)+' · '+impressumLink(dir);

// Size the illustrated guides from their source assets. For print SVGs the
// viewBox supplies the aspect ratio without treating millimetres as pixels.
function imageSize(file) {
  if (previews.has(file)) return [1200,1200];
  if (file.endsWith('.png')) {
    const png = fs.readFileSync(path.join(docs,file));
    return [png.readUInt32BE(16),png.readUInt32BE(20)];
  }
  const svg = output.get(file) || read(file);
  const box = svg.match(/\bviewBox="0 0 (\d+) (\d+)"/);
  if (!box) throw Error('Missing image size for '+file);
  return [Number(box[1]),Number(box[2])];
}

function prioritizeImages(file,html) {
  let first = true;
  return html.replace(/<img\b[^>]*>/g,tag=>{
    const loading = first ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
    first = false;
    let size = '';
    if (!tag.includes(' width="')) {
      const src = tag.match(/\bsrc="([^"]+)"/)[1];
      const [width,height] = imageSize(new URL(src,origin+'/'+file).pathname.slice(1));
      size = ' width="'+width+'" height="'+height+'"';
    }
    return tag.replace(/ (loading|decoding)="[^"]*"/g,'')
      .replace('<img','<img '+loading+' decoding="async"'+size);
  });
}

function register(file,html) {
  if (urls.has(file) || !/^(?:(?:[a-z]+\/)?[a-z0-9]+(?:-[a-z0-9]+)*|deck2000_models|deck2000_parts|user_models|user_circuits)\.html$/.test(file))
    throw Error('Duplicate or malformed URL '+file);
  urls.add(file);
  if (fs.existsSync(path.join(docs,file)) && !read(file).includes(generated))
    throw Error('Refusing to overwrite '+file);
  html = prioritizeImages(file,html);
  output.set(file,html.replace('<!doctype html>','<!doctype html>\n'+generated).replace('<html lang="en">',htmlRoot));
}

// The Models section is already the first breadcrumb on model pages.
function breadcrumbs(crumbs=[]) {
  return crumbs[0]?.[1]===home ? crumbs : [['Deck2000',home],...crumbs];
}

const collections = [];
const projectLicense = template.match(/<link rel="license" href="([^"]+)"/)[1];
const previews = new Map();
const gridPreviews = {};
const schema = createSchema({origin,home,docs,entries,breadcrumbs,sections,collections,projectLicense,previews,identity});

// Most cards use the primary image and its existing alt text. Keep SVGs in
// the guide itself and use the matching device render for social previews.
function socialFields(page,data) {
  const primary = data.primaryImageOfPage;
  const file = page.shareImage?.file || new URL(primary.contentUrl).pathname.slice(1);
  const alt = page.shareImage?.alt || (page.instructions ? primary.caption : primary.description);
  const url = origin+'/'+file;
  const [width,height] = imageSize(file);
  const type = previews.has(file) ? 'image/webp' : 'image/png';
  const article = data.mainEntity?.['@type']==='TechArticle';
  const handle = '@'+new URL(identity.profiles.X).pathname.slice(1);
  return {
    'og:type':article ? 'article' : 'website','og:site_name':'Deck2000','og:locale':'en_US',
    'og:title':page.title,'og:description':page.description,'og:url':data.url,
    'og:image':url,'og:image:secure_url':url,'og:image:type':type,
    'og:image:width':width,'og:image:height':height,'og:image:alt':alt,
    ...(article && {'article:author':origin+'/'+identity.path,
      'article:section':page.pinout ? 'Pinouts' : page.programming ? 'Programming' : page.instructions.wiring ? 'Wiring' : 'Build guides'}),
    'twitter:card':width>=600 ? 'summary_large_image' : 'summary',
    'twitter:site':handle,'twitter:creator':handle,'twitter:title':page.title,
    'twitter:description':page.description,'twitter:image':url,'twitter:image:alt':alt
  };
}

function socialTags(fields) {
  return Object.entries(fields).map(([field,value])=>{
    const attribute = field.startsWith('twitter:') ? 'name' : 'property';
    return `<meta ${attribute}="${field}" content="${escape(value)}">`;
  }).join('\n');
}

function metadata(page) {
  const {path:dir,title,description} = page;
  const url = origin+'/'+dir;
  const graph = page.schema || schema(page);
  return `<title>${escape(title)}</title>
<meta name="author" content="${escape(identity.name)}">
<meta name="description" content="${escape(description)}">
<meta name="robots" content="${page.noindex ? 'noindex' : 'max-image-preview:large'}">
<link rel="canonical" href="${url}">
${socialTags(page.social || socialFields(page,graph[0]))}
<script type="application/ld+json">${JSON.stringify(graph).replaceAll('<','\\u003c')}</script>`;
}

// Share the header, navigation and theme with the interactive library.
function layout(page,key,content,cards) {
  const dir = page.path, base = prefix(dir);
  const current = dir===menuPaths.wiring || dir.startsWith('wiring/') ? 'wiring' : key;
  let html = template.replace('#nav-{{current}}',menuPaths[current] ? '#nav-'+current : '');
  if (content) html = html.slice(0,html.indexOf('<main'))+
    (page.webApp ? '<main class="wrap '+page.webApp.className+'">' : '<main class="reference" '+(page.viewer || '')+'>')+
    '{{content}}</main>\n'+
    (dir===identity.path ? '' : '<footer class="site-credit">'+credit(dir)+'</footer>\n')+
    (page.webApp ? '' : '<script src="lib/reference.js"></script>\n')+'</body>\n</html>\n';
  if (content && content.includes('class="circuit-panel"'))
    html = html.replace('</head>','<link rel="stylesheet" href="lib/circuit.css">\n</head>');
  if (page.pinout || dir==='pinouts.html') {
    html = html.replace('</head>','<link rel="stylesheet" href="lib/pinout.css">\n<script defer src="lib/pinout-viewer.js"></script>\n</head>');
  }
  const styles = page.webApp?.styles || [content?'reference':'editor'];
  html = html.replace('{{styles}}',styles.map(name=>'<link rel="stylesheet" href="lib/'+name+'.css">').join('\n'))
    .replaceAll('{{current}}',current)
    .replaceAll(/(src|href)="(lib\/|models\/|components\/|parts\/|favicon|apple-touch)/g,'$1="'+base+'$2')
    .replace('{{metadata}}',()=>metadata(page));
  if (content) return html.replace('{{content}}',()=>content);
  for (const section of Object.keys(sections)) {
    html = html.replace('{{topics-'+section+'}}',()=>
      collectionLinks(dir,collections.filter(group=>group.key===section)));
    html = html.replace(new RegExp('data-intro="'+section+'"( hidden)?'),'data-intro="'+section+'"'+(section===key?'':' hidden'));
  }
  return html.replace('{{impressum}}',impressumLink(dir))
    .replace('{{guides}}',base+'build-guides.html').replaceAll('{{wiring}}',base+menuPaths.wiring)
    .replace('{{section}}',catalog[key].label).replace('{{heading}}',page.heading || catalog[key].noun+' Library')
    .replaceAll('Search models', 'Search '+key).replace('Model filters',catalog[key].noun+' filters')
    .replaceAll('Model types',catalog[key].noun+' types').replace('{{cards}}',()=>cards);
}

function article(page,key,content) {
  const crumbs = breadcrumbs(page.crumbs).map(([label,target])=>link(page.path,target,label));
  const html = `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.join(' / ')}</nav>\n${content}`;
  register(page.path,layout(page,key,html));
}

function impressum() {
  const {path,name,profiles} = identity;
  const privacy = {id:'gdpr',name:'GDPR statement',
    text:'We do not use Cookies, so preferences and drafts stay in your browser. GitHub Pages hosts this site and logs IP addresses for security.',
    policy:'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'};
  const page = {path,title:'Impressum – '+name+' | Deck2000',privacy,
    shareImage:{file:'apple-touch-icon.png',alt:'Deck2000 icon with three yellow layers on a dark background'},
    description:'Read the Deck2000 legal notice and GDPR statement, meet author and maintainer '+name+', and find the project on GitHub and social media.'};
  const links = Object.entries(profiles).map(([label,url])=>anchor(url,label,' rel="me"')).join(' · ');
  article(page,'impressum',`<h1>Impressum</h1>
<p id="${identity.id}"><strong>${escape(name)}</strong> is the author and maintainer of Deck2000.</p>
<section><h2>Project files</h2>
<p>Deck2000 is a library of 3D-printable cyberdecks, robots and parts. The repository includes the model files, wiring diagrams and source code for the offline viewer.</p>
${anchor(repository,'Deck2000 on GitHub',' class="btn github-link"')}</section>
<section><h2>Follow and support OrbiterLab</h2>
<p>${links}</p></section>
<section id="${privacy.id}" aria-labelledby="gdpr-title"><h2 id="gdpr-title">${escape(privacy.name)}</h2>
<p>${escape(privacy.text)} ${anchor(privacy.policy,'GitHub Privacy Statement')}</p></section>`);
}

const usage = new Map();
for (const [key,library] of Object.entries(catalog)) {
  for (const item of library.entries) {
    const {id} = item;
    if (entries[id]) throw Error('Ambiguous catalog ID '+id);
    const {slug:filename,...identity} = publicName(key,item);
    const base = key+'/'+filename;
    entries[id] = {...identity,path:base+'.html',viewer:base+'-3d.html'};
    if (guides[id]) entries[id].guide = base+'-build-guide.html';
    if (previews.has(image(id))) throw Error('Duplicate image name '+image(id));
    previews.set(image(id),{name:identity.name,section:key});
    if (!fs.existsSync(path.join(docs,image(id))))
      throw Error('Run node tools/render_previews.cjs'+(item.bill?'':' --objects')+' for '+id);
    if (item.bill) {
      entries[id].editor = base+'-editor.html';
      editors.add(entries[id].editor);
      const preview = item.files.json.preview;
      if (!preview) throw Error('Refresh model previews first: '+id);
      const {key,initial,extent} = preview;
      gridPreviews[id] = {key,initial,extent,image:image(id)};
      for (const row of [...item.bill.parts,...item.bill.helpers]) {
        const part = row.part || row.id;
        if (!usage.has(part)) usage.set(part,new Set());
        usage.get(part).add(id);
      }
    }
  }
}

const {prints,publish,printReport}=require('./masses.cjs');
const massGroups=publish(entries);
output.set('parts/masses.csv',printReport(entries));
function massLabel(id) {
  const label=entries[id].massLabel;
  return label?'<span class="part-mass">'+escape(label)+'</span>':'';
}
function printWeightNote(id) {
  const {volumes,calibration,allocated}=prints;
  const volume=volumes[id].toFixed(3);
  const set=allocated.get(id);
  if (!set && !prints.modeled.has(id)) return '';
  const explanation=set ?
    'This piece has a volume of '+volume+' cm³. Its weight is a share of the '+set.grams+' g measured together, allocated by volume. Different materials or infill can change the split.' :
    'The model encloses '+volume+' cm³. We used an effective density of '+calibration.densityGPerCm3.toFixed(3)+' g/cm³ from '+calibration.used.length+' weighed prints. Material, walls and infill can change the result.';
  return '<details class="weight-note"><summary>How we estimated the weight</summary><p>'+escape(explanation)+'</p></details>';
}
function collectionLinks(dir,list) {
  if (!list.length) return '';
  return '<span class="collection-links">'+list.map(({path,label})=>link(dir,path,label)).join('')+'</span>';
}

function simulateModel(dir,viewer) {
  return link(dir,simulationLink(viewer),'Simulate',' class="btn primary simulate-model"');
}
function collectionCard(dir,{id,spec,description,assembly}) {
  const {name,path,viewer,wiring} = entries[id];
  const note = assembly ? assembly.model.description.split(/(?<=\.)\s/)[0] : spec || description;
  const diagrams = wiring ? link(dir,path+'#wiring',wiring.isolation?'Terminal isolation':wiring.count+' wiring diagrams') : '';
  return '<article class="collection-card">'+
    '<a class="still" href="'+prefix(dir)+viewer+'"><img loading="lazy" decoding="async" width="1200" height="1200" src="'+
    prefix(dir)+image(id)+'" alt="View '+escape(name)+' in 3D"></a>'+
    '<h2>'+link(dir,path,name)+'</h2>'+
    (name.endsWith(note) ? '' : '<p>'+escape(note)+'</p>')+diagrams+
    (assembly?simulateModel(dir,viewer):'')+'</article>';
}

function publishCollections() {
  for (const [key,label,description,match] of categories) {
    const members = catalog[key].entries.filter(item=>match.test(item.id));
    if (members.length<2) throw Error('Too few objects for '+label);
    const dir = key+'/'+slug(label)+'.html';
    const page = {path:dir,label,title:collectionTitle(key,label),
      description:collectionDescription(label,description),picture:image(members[0].id),crumbs:[[catalog[key].label,sections[key].path]],
      items:members.map(item=>entries[item.id])};
    const cards = members.map(item=>collectionCard(dir,item)).join('\n');
    article(page,key,'<h1>'+escape(label)+'</h1><p>'+escape(description)+'</p>'+
      '<div class="diagram-grid">'+cards+'</div>');
    collections.push({key,label,path:dir,ids:members.map(item=>item.id)});
  }
  for (const [board,controllers,description] of wiringCategories) {
    const ids = controllers.map(id=>'electronics_'+id);
    const label = board+' Wiring Diagrams';
    const dir = 'wiring/'+slug(label)+'.html';
    const groups = new Map(),items = [];
    for (const id of ids) {
      const guides = [...pairPages.values()].filter(guide=>guide.host.id===id);
      if (!guides.length) throw Error('Missing wiring collection controller '+id);
      for (const guide of guides) {
        if (!groups.has(guide.category)) groups.set(guide.category,[]);
        groups.get(guide.category).push(guide);
      }
    }
    const shortcuts = [...groups].map(([category,group])=>anchor('#'+slug(category),
      category+' ('+group.length+')',' class="btn"')).join('');
    const gallery = [...groups].map(([category,group])=>{
      const cards = group.map(guide=>{
        items.push({name:guide.name,path:guide.dir});
        return diagramCard(dir,guide);
      });
      return '<section id="'+slug(category)+'"><h2>'+escape(category)+'</h2>'+
        '<div class="diagram-grid">'+cards.join('\n')+'</div></section>';
    });
    const page = {path:dir,label,title:collectionTitle('wiring',label),description:collectionDescription(label,description),
      picture:image(ids[0]),crumbs:[['Wiring',menuPaths.wiring]],items};
    article(page,'electronics','<h1>'+escape(label)+'</h1><p>'+escape(description)+'</p>'+
      '<p>'+ids.map(id=>entryLink(dir,id)).join(' · ')+'</p>'+
      '<nav class="diagram-shortcuts" aria-label="Device groups">'+shortcuts+'</nav>'+gallery.join('\n'));
    collections.push({key:'wiring',label,path:dir,ids});
  }
}

function grid(key) {
  const library = catalog[key], page = sections[key];
  const cards = library.entries.map(({id,description,assembly})=>{
    const {name,short,path,viewer,wiring} = entries[id];
    const pinout = entries[id].pinout;
    const pinBadge = pinout ? anchor(pinout.path,'Pinout',' class="open-pinout"') : '';
    const badge = wiring ? anchor(path+'#wiring',wiring.isolation?'Terminal isolation':wiring.count+' wiring diagrams',' class="open-wiring"') : '';
    return `<article class="static-card"><a class="static-preview" href="${viewer}">
<img loading="lazy" src="${image(id)}" alt="${escape(name)} 3D model" width="1200" height="1200"></a>
<a class="static-title" href="${path}"><strong>${escape(key==='parts' ? name : short)}</strong></a>
${massLabel(id)}<span>${escape(cardSummary(assembly?.model.description || description))}</span>${pinBadge}${badge}${assembly?simulateModel(page.path,viewer):''}</article>`;
  }).join('\n');
  page.picture = image(library.entries[0].id);
  page.schema = schema({...page,items:library.entries.map(({id})=>entries[id])});
  page.social = socialFields(page,page.schema[0]);
  register(page.path,layout(page,key,null,cards));
}

function materialList(dir,bill) {
  const rows = [...bill.parts,...bill.helpers].map(({id,part,variant,quantity})=>{
    const download = part && !variant ? link(dir,'parts/'+part+'.stl','STL',' download') : '';
    return `<tr><td>${quantity}</td><td>${entryLink(dir,id||part)}${variant?' · '+escape(variant)+' (modified)':''}</td>
<td>${part ? download || 'Variant' : 'Hardware'}</td></tr>`;
  });
  return `<section id="bill-of-materials"><h2>Parts list</h2><table><thead><tr><th>Qty</th><th>Component</th><th>File or type</th></tr></thead>
<tbody>${rows.join('\n')}</tbody></table></section>`;
}

function navigation(id,dir) {
  const {path,viewer,editor} = entries[id];
  const count = connections.get(id)?.length;
  const tabs = [[path,'Overview'],[viewer,'3D Model']];
  if (entries[id].pinout) tabs.push([entries[id].pinout.path,'Pinout']);
  if (entries[id].wiring?.isolation) tabs.push([path+'#wiring','Terminal isolation']);
  if (count) tabs.push([path+'#wiring','Wiring Diagrams ('+count+')']);
  if (guides[id]) tabs.push([guideFile(id),'Build Guide']);
  if (editor) tabs.push([editor,'Edit Model']);
  return '<nav class="object-nav" aria-label="Object pages">'+tabs.map(([target,label])=>
    link(dir,target,label,target===dir || (dir.startsWith('wiring/') && target.endsWith('#wiring')) ? ' aria-current="page"' : '')).join('')+'</nav>';
}

// Measure the original vertices, without preview rotations. Assemblies use
// their installed placements and the lightweight helper meshes used in BOMs.
const meshes = new Map();
function mesh(file) {
  if (!meshes.has(file)) {
    const model = new THREE.OBJLoader().parse(read(file));
    let triangles = 0;
    model.traverse(node=>{
      if (node.isMesh) triangles += node.geometry.attributes.position.count/3;
    });
    meshes.set(file,{model,triangles});
  }
  return meshes.get(file);
}

function geometryFacts(item,file) {
  const box = new THREE.Box3();
  let triangles = 0;
  const layers = item.files.json?.layers || [{}];
  for (const {instance} of layers) {
    const source = !instance ? file : instance.helper ? 'components/'+instance.helper+'.obj' :
      instance.variant ? 'models/'+item.id+'/variants/'+instance.variant+'.obj' : 'parts/'+instance.part+'.obj';
    const data = mesh(source);
    const {group,size} = preparePart(data.model.clone(),instance);
    group.updateMatrixWorld();
    box.expandByObject(group,true);
    if (!instance) {
      // Reuse the parsed OBJ to record the first view without serializing
      // geometry or image data into the browser's page map.
      const obj = item.files.obj;
      const placement = obj.layers?.[0].instance;
      let pose;
      if (placement) {
        const placed = preparePart(data.model.clone(),placement);
        pose = {initial:componentPreviewPose(placement.fastener),
          extent:new THREE.Box3().setFromObject(placed.group).getSize(new THREE.Vector3())};
      } else {
        pose = partPreviewPose(group,size,obj);
      }
      gridPreviews[item.id] = {key:obj.encoded.key,image:image(item.id),initial:pose.initial,
        extent:pose.extent.toArray(),...(!placement && {rotation:group.quaternion.toArray()})};
    }
    triangles += data.triangles;
  }
  const size = box.getSize(new THREE.Vector3()).toArray().map(n=>Number(n.toFixed(2)));
  if (!size.every(Number.isFinite) || !triangles) throw Error('Invalid mesh for '+item.id);
  return '<div class="mesh-facts"><strong>'+(item.bill?'Assembled size':'Mesh size')+' · X × Y × Z</strong>'+
    '<span>'+size.join(' × ')+' mm</span><span>'+triangles.toLocaleString('en-US')+' triangles'+
    (item.bill?' · '+layers.length+' instances':'')+'</span></div>';
}

function interactivePage(key,item,files,editing=false) {
  const {id} = item;
  const {name,path,viewer,editor} = entries[id];
  const dir = editing ? editor : viewer;
  const heading = name+(editing?' – Assembly editor':' – 3D model');
  const formats = files.map(([,format])=>format).join(' and ');
  const page = {path:dir,item,files,title:objectTitle(id,entries[id],editing?'editor':'viewer'),picture:image(id),noindex:editing,
    description:editing ? 'Edit the '+name+' assembly and save a local JSON copy.' :
      viewerDescription(key,entries[id],item,formats),
    viewer:`data-section="${key}" data-item="${id}" data-mode="${editing?'edit':'viewer'}"`,
    crumbs:[[catalog[key].label,sections[key].path],[name,path]]};
  const downloads = files.map(([file,format])=>link(dir,file,'Download '+(item.withL9110S?'DRV8833 ':'')+format,' class="btn" download'));
  const help = item.bill ? 'Select an instance to highlight it in the parts list. Use Explode to inspect the assembly.' :
    'Drag to rotate, scroll to zoom and use wireframe to inspect the mesh.';
  article(page,key,navigation(id,dir)+`<div class="overview">
<div class="still"><img width="1200" height="1200" src="${prefix(dir)+image(id)}" alt="${escape(heading)}"></div>
<div><h1>${escape(heading)}</h1>${massLabel(id)}
${item.wiring ? featuredWiring(id,dir) : ''}
${editing ? '' : geometryFacts(item,files.at(-1)[0])}
<p>${editing?'Edit component placements and download a copy of the assembly.':help}</p>
<noscript>Enable JavaScript for interactive controls.</noscript>
<div class="downloads">${downloads.join(' ')}</div></div></div>`);
}

function detail(key,item) {
  const {id,bill,wiring,description,spec} = item;
  const {name,path:dir} = entries[id];
  const part = key==='parts', model = key==='models';
  const [exampleModel] = usage.get(id) || [];
  const page = {path:dir,item,title:objectTitle(id,entries[id],key),picture:image(id),
    description:overviewDescription(key,entries[id],item,entries[exampleModel]),
    crumbs:[[catalog[key].label,sections[key].path]]};
  const buttons = [link(dir,entries[id].viewer,'View in 3D',model?' class="btn"':' class="btn primary"')];
  if (model) buttons.push(simulateModel(dir,entries[id].viewer));
  if (wiring?.configurable) {
    const example=wiring.preferred+'--'+id;
    if (!connections.get(id).some(c=>pairPages.get(c.path)?.circuitIds.includes(example)))
      throw Error('Missing configuration example for '+id);
    buttons.unshift(link(dir,'simulation.html?template='+example+'&configure=1','Configure & simulate',' class="btn primary"'));
  }
  if (item.withL9110S)
    buttons.push(link(dir,entries[id].viewer+'#driver=l9110s','L9110S layout in 3D',' class="btn"'));
  const obj = item.section && ['kits/','details/',''].map(folder=>'components/'+folder+id+'.obj')
    .find(file=>fs.existsSync(path.join(docs,file)));
  const files = part ? ['stl','obj'].map(ext=>['parts/'+id+'.'+ext,ext.toUpperCase()]) :
    model ? [['models/'+id+'/model.json','JSON']] : [[obj,'OBJ']];
  if (item.fitSample) files.unshift([item.fitSample,'STL']);
  page.files = files;
  for (const [file,format] of files) buttons.push(link(dir,file,'Download '+format,' class="btn" download'));
  const related = new Set(), resources = [];
  for (const [label,target] of item.links || []) {
    if (target.endsWith('/model.json')) continue;
    if (target.startsWith('#')) {
      const params = new URLSearchParams(target.slice(1));
      const other = params.get(catalog[params.get('view')].param);
      const options = modelOptions(params);
      if (options) resources.push(link(dir,entries[other].viewer+'#'+options,label));
      else if (!usage.get(id)?.has(other)) related.add(other);
    } else if (target.startsWith('https://')) resources.push(anchor(target,label));
    else resources.push(link(dir,resourcePath(entries,target),label));
  }
  const paragraphs = text => '<p>'+escape(text)+'</p>';
  // Use the exact catalog text. Separate layout warnings from the instructions
  // and break up longer assembly notes at sentence boundaries.
  const notes = model ? item.assembly.model.description : description;
  const warning = model ? description.slice(0,description.length-notes.length).trim() : '';
  const chunks = [];
  for (const sentence of notes.split(/(?<=\.) (?=[A-Z])/)) {
    if (!chunks.length || chunks.at(-1).length+sentence.length>335) chunks.push(sentence);
    else chunks[chunks.length-1] += ' '+sentence;
  }
  const type = part ? 'Printable part' : model ? 'Model assembly' : 'Third-party component';
  const {number} = entries[id];
  const product = wiring ? [item.facetName,number && !name.includes(number) ? number : ''].filter(Boolean).join(' · ') : '';
  let content = navigation(id,dir)+`<div class="overview">
<a class="still" href="${prefix(dir)+entries[id].viewer}"><img width="1200" height="1200" src="${prefix(dir)+image(id)}" alt="${escape(name)} in 3D"></a>
<div><div class="eyebrow">${escape(product || type)}</div><h1>${escape(name)}</h1>
${!part && spec?'<p class="measure">'+escape(spec)+'</p>':''}${massLabel(id)}${part ? printWeightNote(id) : ''}
<div class="downloads">${buttons.join('\n')}</div>
${warning ? '<p class="notice">'+escape(warning)+'</p>' : ''}
${wiring ? paragraphs(wiring.summary) : ''}
${paragraphs(chunks.shift())}</div></div>`;
  if (chunks.length) content += '<section><h2>'+(model?'Assembly notes':'Design notes')+'</h2>'+
    chunks.map(paragraphs).join('\n')+'</section>';
  if (item.withL9110S) {
    const qty = bill.helpers.find(h=>h.id==='electronics_drv8833').quantity;
    content += '<section><h2>Motor driver options</h2><p>The parts list and wiring use the DRV8833. '+
      'For a mechanical fit check, substitute '+qty+' × '+entryLink(dir,'electronics_l9110s')+
      (qty===2?' (one per axle)':'')+'. Select L9110S in the 3D view to update the parts list and model JSON. '+
      'Keep the alternate build unpowered until its wiring and current limits have been verified.</p></section>';
  }
  if (model) content += group('Build resources',resources)+materialList(dir,bill);
  for (const set of massGroups) if (set.members.includes(id))
    for (const other of set.members) if (other!==id) related.add(other);
  content += group('Related designs and components',[...related].map(other=>entryLink(dir,other)));
  content += group('Used in',[...(usage.get(id)||[])].map(other=>entryLink(dir,other)));
  const pinout = entries[id].pinout;
  if (pinout) content += `<section class="pinout-feature"><h2>Pinout</h2>
<a class="still" href="${prefix(dir)+pinout.path}"><img src="${prefix(dir)+pinout.diagram}" alt="${escape(name)} pinout"></a>
<p>${link(dir,pinout.path,'Explore the interactive pinout →')} · ${link(dir,'pinouts.html','All pinouts')}</p>${manual.button(dir,id)}</section>`;
  if (wiring?.isolation) {
    const [label,url]=wiring.isolation;
    content+='<section id="wiring"><h2>Terminal isolation</h2>'+featuredWiring(id,dir)+
      '<p>No direct controller pairings. Use a complete, approved power assembly. '+anchor(url,label)+'</p></section>';
  } else if (wiring) {
    content += wiringChoices(item,dir);
    const reasons = unsupported.get(id);
    if (reasons?.length) content += '<section><h2>Connection limits</h2>'+
      reasons.map(([other,reason])=>'<p>'+entryLink(dir,other)+' — '+escape(reason)+'</p>').join('\n')+'</section>';
    content += '<p>'+link(dir,menuPaths.wiring,'Browse all wiring diagrams')+'</p>';
  }
  if (item.details) content += '<section><h2>Reference geometry</h2>'+item.details.map(paragraphs).join('')+'</section>';
  if (!model) content += group('Sources and files',resources);
  content += collectionLinks(dir,collections.filter(group=>group.ids.includes(id)));
  article(page,key,content);
  interactivePage(key,item,files);
  if (model) interactivePage(key,item,files,true);
}

// One canonical guide for both directions. Different fan sizes and display
// layouts share a guide only when their plans and drawings actually match.
// Blank prototyping boards describe placement only. They have no fixed circuit.
const electronics = catalog.electronics.entries.filter(item=>item.group!=='pcb');
const hosts = electronics.filter(item=>item.wiring.host);
const manual = require('./controller_manual.cjs')({entries,hosts,article,image,link,escape});
const devices = electronics.filter(item=>!item.wiring.host);
const connections = new Map(electronics.map(item=>[item.id,[]]));
const unsupported = new Map(electronics.map(item=>[item.id,[]]));
const circuits = require('./circuits.cjs');
const circuitPages = require('./circuit_pages.cjs')(output);
const pairPages = new Map();
const drawingPaths = new Map();
function drawing(svg,label) {
  const digest = createHash('sha256').update(svg).digest('hex').slice(0,16);
  if (!drawingPaths.has(digest)) {
    const file = 'wiring/diagrams/'+slug(label)+'-'+digest+'.svg';
    output.set(file,svg);
    drawingPaths.set(digest,file);
  }
  return drawingPaths.get(digest);
}
function pair(host,device,input) {
  const h = host.wiring, d = device.wiring;
  const plan = d.connect(h,input);
  if (plan.reason) {
    circuitPages.excluded.push({controller:host.id,device:device.id,option:input??null,reason:plan.reason});
    unsupported.get(device.id).push([host.id,plan.reason]);
    unsupported.get(host.id).push([device.id,plan.reason]);
    return;
  }
  const compiled=circuits.compile(device.id,h,d,plan,input);
  plan.blocks=compiled.blocks;
  // A loose holder is never a power source. Both references lead to the
  // same protected-pack guide, including its regulator source selector.
  const primary = plan.holder ? devices.find(item=>item.id==='electronics_d24v50f5') : device;
  if (plan.holder) input='holder';
  const controller = entries[host.id].wire, component = entries[primary.id].wire;
  const type = connectionType(primary,plan);
  const variant = primary.wiring.variants?.[input];
  const source = input ? ' · '+(variant || primary.wiring.inputs[input]) : '';
  const addBus = ['I²C','SPI','UART','HDMI','CSI-2','DSI'].includes(type) &&
    !('-'+slug(component)+'-').includes('-'+slug(type)+'-');
  const name = controller+' to '+component+source+(addBus ? ' ('+type+')' : '');
  const dir = 'wiring/'+slug(name)+'.html';
  const circuitId=circuitPages.register(compiled.doc,dir,entries[device.id].name);
  const sheets = diagrams.views(h,plan,diagrams.project(h,compiled.sheets));
  const pictures = sheets.map((sheet,i,all)=>({
    path:drawing(diagrams.render(sheet,i,all.length),sheet.left.name+' '+sheet.right.name),
    label:sheet.label+' · '+sheet.left.name+' to '+sheet.right.name,note:sheet.note
  }));
  if (!pictures.length) throw Error('Missing diagrams for '+name);
  const family = h.pi || controller.startsWith('Raspberry Pi') ? 'Raspberry Pi' :
    h.nano ? 'Arduino' : h.esp8266 ? 'ESP8266' : 'ESP32';
  connections.get(device.id).push({path:dir,label:controller+source,family});
  const via = plan.driver || plan.monitor;
  if (via) connections.get(via).push({path:dir,label:controller+' · '+component,family});
  if (pairPages.has(dir)) {
    const previous = pairPages.get(dir);
    if (JSON.stringify([plan,pictures,primary.wiring.summary])!==JSON.stringify([previous.plan,previous.pictures,previous.device.wiring.summary]))
      throw Error('Distinct wiring plans share '+dir);
    previous.devices.push(device.id);
    previous.circuitIds.push(circuitId);
    return;
  }
  const category = device.facetName || device.group;
  connections.get(host.id).push({path:dir,label:component+source,family:category});
  pairPages.set(dir,{circuitIds:[circuitId],host,device:primary,devices:[device.id],input,plan,pictures,name,dir,
    controller,component:component+source,category,type,bus:addBus ? type : ''});
}

// Display the connection used in the guide. Some profile labels describe
// voltage or a product feature instead of the interface.
function connectionType({id,group,wiring},plan) {
  if (id==='electronics_potentiometer' || id==='resistor') return plan.monitor?'I²C':'Analog input';
  if (plan.driver==='electronics_pca9685') return 'I²C';
  const {type} = wiring;
  if (type.includes('I²C')) return 'I²C';
  if (type.includes('UART')) return 'UART';
  if (id==='motor_feetech_st3215_c018') return plan.mode;
  if (id==='motor_sg90' || id==='motor_rds3218' || group==='fan') return 'PWM';
  if (id==='electronics_hw104_pam8403') return 'Analog audio';
  if (id==='electronics_hw069_tm1637') return 'CLK / DIO';
  if (id==='display_max7219_8x8') return 'DIN / CS / CLK';
  if (id.startsWith('display_ws2812b')) return 'WS2812B';
  if (id==='electronics_relay_5v_1ch' || id==='electronics_kcd1') return 'Digital GPIO';
  if (id==='electronics_usb_a_2_wire' || group==='power') return 'Power';
  if (group==='displays' || type.startsWith('CSI-2')) return type.split(' · ')[0];
  if (group==='motor') return 'Motor driver';
  if (group==='connector') return 'Passive';
  return 'Digital GPIO';
}

function previewOptions(item) {
  const pairs = connections.get(item.id);
  if (item.wiring.isolation) {
    if (pairs.length) throw Error('Isolated component has a wiring partner');
    const {type,summary}=item.wiring;
    const image=drawing(diagrams.cellIsolation(),'18650 battery cell isolation');
    entries[item.id].wiring={type,summary,isolation:image};
    return;
  }
  if (!pairs.length) throw Error('Missing wiring preview for '+item.id);
  const preferred = item.wiring.preferred || 'electronics_raspberry_pi_4b';
  const options = {};
  // A controller has one featured device. A peripheral can follow the
  // reader's choice of controller, constrained to its supported pairings.
  const choices = item.wiring.host ?
    [pairs.find(pair=>pairPages.get(pair.path).devices.includes('display_ssd1306_096')) || pairs[0]] : pairs;
  let initial;
  for (const {path,label} of choices) {
    const {controller,host,pictures,plan} = pairPages.get(path);
    // Keep the monitor's own guide as its preview. Its gallery also
    // includes tests in which it measures another device.
    if (plan.monitor===item.id) continue;
    const key = slug(controller);
    options[key] ??= {label,path,image:pictures[0].path};
    if (!initial || host.id===preferred) initial = key;
  }
  const {type,summary} = item.wiring;
  entries[item.id].wiring = {count:pairs.length,initial,options,type,summary};
}

function featuredWiring(id,dir) {
  const {path,wiring} = entries[id];
  if (wiring.isolation) return `<div class="wiring-feature">
<a href="${prefix(dir)+wiring.isolation}"><span class="sample-heading"><strong>Terminal isolation</strong><span>Open SVG ↗</span></span>
<img width="960" height="600" src="${prefix(dir)+wiring.isolation}" alt="${escape(entries[id].name)} with both terminals isolated"></a></div>`;
  const sample = wiring.options[wiring.initial];
  return `<div class="wiring-feature">
<a class="wiring-sample" href="${prefix(dir)+sample.path}">
<span class="sample-heading"><strong>${escape(sample.label)}</strong><span>View wiring ↗</span></span>
<img width="960" height="600" src="${prefix(dir)+sample.image}" alt="Wiring diagram for ${escape(entries[id].name)}">
</a>
${link(dir,path+'#wiring','All '+wiring.count+' wiring diagrams →',' class="all-diagrams"')}
</div>`;
}

// Use the familiar ASCII spelling of I²C in shareable filter URLs.
const filterValue = label => slug(label.normalize('NFKC'));

function diagramCard(dir,guide,label) {
  const {controller,component,category,type,pictures,plan,name,devices,host} = guide;
  const index = dir===menuPaths.wiring;
  const search = index ? [host.wiring.name,...[host.id,...devices,plan.driver,plan.monitor].filter(Boolean).flatMap(id=>{
    const {name,short,number,aliases} = entries[id];
    return [name,short,number,aliases];
  })].filter(Boolean).join(' ') : '';
  const filters = index ? ` data-category="${filterValue(category)}" data-type="${filterValue(type)}" data-search="${escape(search)}"` : '';
  const code = plan.example ? '<span class="code-label"><b aria-hidden="true">&lt;/&gt;</b> Code</span>' : '';
  return `<a class="diagram-card" href="${prefix(dir)+guide.dir}" data-controller="${slug(controller)}"${filters}>
<img loading="lazy" decoding="async" width="960" height="600" src="${prefix(dir)+pictures[0].path}" alt="${escape(name)} wiring diagram">
<span class="diagram-caption"><strong>${escape(label || component)}</strong>
${index || dir.startsWith('wiring/') ? '<span class="board-name">'+escape(controller)+'</span>' : ''}
<span class="diagram-meta"><span class="connection-type">${escape(type)}</span><span>${pictures.length} ${pictures.length===1?'step':'steps'}</span>${code}</span>
</span></a>`;
}

function wiringChoices(item,dir) {
  const groups = new Map();
  const overview = dir===entries[item.id].path;
  for (const {path,label,family} of connections.get(item.id)) {
    if (!groups.has(family)) groups.set(family,[]);
    const guide = pairPages.get(path);
    const attrs = ' data-controller="'+slug(guide.controller)+'"'+(path===dir ? ' aria-current="page"' : '');
    groups.get(family).push(overview ? diagramCard(dir,guide,label) : '<li>'+link(dir,path,label,attrs)+'</li>');
  }
  if (!overview) {
    // Switching guides should stay compact even for many power options.
    const choices = [...groups].map(([family,items])=>
      '<div><h3>'+escape(family)+'</h3><ul>'+items.join('')+'</ul></div>').join('');
    const count=new Set(connections.get(item.id).map(pair=>pairPages.get(pair.path).host.id)).size;
    return '<details class="switch-controller"><summary>Change controller'+
      (item.wiring.inputs?' or power source':item.wiring.variants?' or circuit':'')+
      ' ('+count+' compatible '+(count===1?'board':'boards')+')'+'</summary><div class="wiring-choices">'+choices+'</div></details>';
  }
  const families = [...groups];
  if (!item.wiring.host) {
    const order = ['Raspberry Pi','Arduino','ESP32','ESP8266'];
    families.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b));
  }
  const shortcuts = families.length<2 ? '' : '<nav class="diagram-shortcuts" aria-label="Wiring groups">'+
    families.map(([family,cards])=>anchor('#wiring-'+slug(family),family+' ('+cards.length+')',' class="btn"')).join('')+'</nav>';
  const gallery = families.map(([family,cards])=>
    '<div class="diagram-family" id="wiring-'+slug(family)+'"><h3>'+escape(family)+'</h3>'+
    '<div class="diagram-grid">'+cards.join('\n')+'</div></div>').join('\n');
  return `<section id="wiring"><h2>Wiring diagrams</h2>
<p>Choose a ${item.wiring.host?'device':'controller'} to connect to ${escape(entries[item.id].name)}.</p>
${shortcuts}<div class="diagram-families">${gallery}</div></section>`;
}

function wiringGuide(guide) {
  const {host,device,devices,plan,pictures,name,dir} = guide;
  const h = host.wiring, d = device.wiring;
  const subjects = [host.id,...devices];
  if (plan.driver) subjects.push(plan.driver);
  if (plan.monitor) subjects.push(plan.monitor);
  const steps = [...plan.steps];
  const troubleshooting = steps.at(-1)?.startsWith('If ') ? steps.pop() : '';
  // Shared wiring plans apply to several sizes. Let the reader pick the
  // component instead of sending everyone to the first size's model.
  const navigationBar = devices.length===1 || plan.holder ? navigation(device.id,dir) :
    '<nav class="object-nav" aria-label="Components">'+entryLink(dir,host.id)+
    anchor('#components','Compatible components')+'</nav>';
  const page = {path:dir,title:wiringTitle(guide),picture:pictures[0].path,
    shareImage:{file:image(device.id),alt:'3D view of the '+entries[device.id].name},
    description:wiringDescription(guide),
    crumbs:[['Electronics',menuPaths.electronics],['Wiring',menuPaths.wiring]]};
  const tables = plan.blocks.map(({left,right,rows},i)=>
    `<table id="pin-table-${i+1}"><thead><tr><th scope="col">${escape(left)}</th><th scope="col">${escape(right)}</th></tr></thead><tbody>
${rows.map(([a,b])=>'<tr><td>'+escape(a)+'</td><td>'+escape(b)+'</td></tr>').join('\n')}
</tbody></table>`).join('\n');
  // Inline the original SVG so wire selection also works over file://.
  // Leave all steps and individual downloads accessible without scripts.
  const figures = pictures.map(({path,label},i)=>`<figure id="diagram-${i+1}">
<div class="sheet">${output.get(path)}</div>
<figcaption>${i+1} · ${escape(label)} ${link(dir,path,'Download SVG',' download')}</figcaption></figure>`).join('\n');
  const references = [...h.docs,...(plan.docs||[])];
  const sources = references.map(([label,url])=>anchor(url,label));
  const preflight = 'These examples have not been bench-tested on every hardware revision. Use one guide at a time. Compare the exact board revision, connector orientation and pin labels with its schematic. Stop if anything differs. With every source disconnected, check polarity and continuity. Verify each supply separately with a DC voltmeter before attaching electronics. Never measure voltage in current mode.';
  const startup = 'Use a current-limited, isolated low-voltage supply. Check peak demand against every rail, cable and connector. Fuse power branches at the source. Prevent backfeed through USB or signals into an unpowered board. Disconnect immediately if the current rises unexpectedly or a part heats up.';
  const passive = device.id.startsWith('electronics_header_');
  const caution = plan.caution || 'Check supply and logic voltages for this exact revision. Never apply 5 V to a 3.3 V signal pin.';
  const checks = passive ? '' : '<details class="safety-checks"><summary>Checks before applying power</summary><p>'+preflight+'</p><p>'+startup+'</p></details>';
  const headline = name+' wiring diagram';
  const notice = 'Disconnect all power before wiring.';
  const setup = 'Setup and first test';
  const power = passive ? 'Keep all power disconnected throughout this test.' : plan.supply || h.supply+' via '+h.usb;
  page.instructions = {headline,subjects,pictures,sources:references,
    wiring:{type:guide.type,controller:guide.controller,component:guide.component,alternatives:devices.length>1 && !plan.holder,
      power:h.name+' power · '+power,blocks:plan.blocks,troubleshooting},
    procedures:[{name:setup,steps:steps.map(text=>({text})),
      description:[notice,caution,...(passive?[]:[preflight,startup])].join(' ')}],
    examples:plan.example ? [codeExample(plan.example)] : []};
  article(page,'electronics',`${navigationBar}
<h1>${escape(headline)}</h1>
<div class="wiring-actions">${circuitPages.launch(guide.circuitIds)}${wiringChoices(device,dir)}</div>
<p class="notice wiring-notice"><strong>${notice}</strong> ${escape(caution)}</p>
${checks}
<div class="schematics" id="wiring-steps">${figures}</div>
<div id="components">${group('Components',subjects.map(id=>entryLink(dir,id)))}</div>
<p>${escape(d.summary)}</p>
<p id="power"><strong>${escape(h.name)} power</strong> · ${escape(power)}</p>
${passive?'':'<p>'+escape(h.summary)+'</p>'}
<section><h2>Pin connections</h2>${tables}</section>
${circuitPages.panel(guide.circuitIds)}
<section id="setup"><h2>${setup}</h2><ol>${steps.map((step,i)=>'<li id="setup-step-'+(i+1)+'">'+escape(step)+'</li>').join('\n')}</ol>
${manual.example(dir,host.id,plan.example)}
${plan.example?'<h3 id="example-code">'+escape(plan.example.title)+'</h3><pre><code>'+escape(plan.example.code)+'</code></pre>':''}</section>
${troubleshooting?'<section id="troubleshooting"><h2>Troubleshooting</h2><p>'+escape(troubleshooting)+'</p></section>':''}
${group('Documentation',sources)}
${collectionLinks(dir,collections.filter(group=>group.key==='wiring' && group.ids.includes(host.id)))}`);
}

function wiringIndex() {
  const dir = menuPaths.wiring;
  const page = {path:dir,title:'Controller Wiring Diagrams & Pin Connections | Deck2000',
    description:'Find wiring diagrams by controller, component and connection type. Explore pin assignments, power requirements and first tests for Raspberry Pi, Arduino and ESP boards.',
    crumbs:[],picture:image('display_ssd1306_096')};
  const guides = [...pairPages.values()];
  function filter(field,label,all) {
    const values = [...new Set(guides.map(guide=>guide[field]))].sort();
    return `<label>${label}<select name="${field}" aria-controls="diagrams">
<option value="">${all}</option>
${values.map(value=>'<option value="'+filterValue(value)+'">'+escape(value)+'</option>').join('\n')}
</select></label>`;
  }
  // Lead with varied examples. Each card remains a regular link, including
  // when filtering is unavailable or the page is opened as a local file.
  const featured = [
    ['display_ssd1306_096','electronics_raspberry_pi_4b'],
    ['motor_sg90','electronics_arduino_nano_v3'],
    ['electronics_mpu6050_gy521_compact','electronics_esp32_s3_devkitc_1'],
    ['display_st7789_130','electronics_raspberry_pi_pico2']
  ].map(([device,host])=>guides.find(guide=>guide.device.id===device && guide.host.id===host)).filter(Boolean);
  const ordered = [...new Set([...featured,...guides])];
  page.items = ordered.map(({name,dir})=>({name,path:dir}));
  article(page,'electronics',`<div class="heading"><h1>Wiring diagrams</h1>
<span id="count" role="status">${guides.length} guides</span></div>
<p>Explore pin connections, power requirements and first tests for ${hosts.length} controllers and computers. These are single-device reference circuits. Check the full guide and the exact hardware revision before wiring.</p>
${link(dir,manual.path,'Controller programming manual',' class="btn controller-manual"')}
${collectionLinks(dir,collections.filter(group=>group.key==='wiring'))}
<form id="diagram-filters" hidden>
<label>Search<input type="search" name="q" placeholder="e.g. SSD1306" aria-controls="diagrams" autocomplete="off"></label>
${filter('controller','Controller','All controllers')}
${filter('category','Category','All categories')}
${filter('type','Connection','All connections')}
<button type="reset" class="btn">Clear filters</button>
</form>
<p id="no-diagrams" hidden>No matching guides. Try another controller or clear the filters.</p>
<div id="diagrams" class="diagram-grid">${ordered.map(guide=>diagramCard(dir,guide)).join('\n')}</div>`);
}

// Guide authors use paths relative to their model assets, including generated
// bill-of-materials rows. Publish those links relative to the flat HTML file.
function guideTarget(id,href) {
  if (/^(?:https?:|#|mailto:|data:)/.test(href)) return href;
  const url = new URL(href.replaceAll('&amp;','&'),origin+'/models/'+id+'/');
  const file = url.pathname.slice(1);
  if (file==='index.html' && url.hash) {
    const params = new URLSearchParams(url.hash.slice(1));
    const key = params.get('part') || params.get('helper') || params.get('model');
    if (!key) return '../'+sections[params.get('view')].path+url.hash;
    const host = params.get('connect');
    if (host) {
      const pair = [...pairPages.values()].find(p=>p.host.id===host && p.devices.includes(key)
        && (!params.has('input') || params.get('input')===p.input));
      if (!pair) throw Error('Unknown guide pairing '+href);
      return '../'+pair.dir;
    }
    const options = modelOptions(params);
    return '../'+(params.has('model') ? entries[key].viewer : entries[key].path)+(options?'#'+options:'');
  }
  const guide = file.match(/^models\/([^/]+)\/index\.html$/);
  return '../'+(guide ? guideFile(guide[1]) : file)+url.hash;
}

function buildGuides() {
  const dir = 'build-guides.html';
  const cards = [], items = [];
  for (const [id,description] of Object.entries(guides)) {
    const {name,path} = entries[id];
    const file = guideFile(id);
    const page = {path:file,title:objectTitle(id,entries[id],'guide'),picture:image(id),description,
      crumbs:[['Build guides',dir]]};
    const {panel,instances} = circuitPages.model(id,file,name);
    const html = read('../tools/guides/'+id+'.html')
      .replaceAll('{{preview}}','../../'+image(id))
      .replace('{{driver-checks}}',()=>read('../tools/guides/l9110s-checks.html'))
      .replace(/(href|src)="([^"]+)"/g,(_,attr,href)=>attr+'="'+escape(guideTarget(id,href))+'"')
      .replace('<nav>',()=>'<nav>'+link(file,path,'Model details')+' '+manual.buildLinks(file,instances)+' ')
      .replace('</html>',()=>'<footer>'+credit(file)+'</footer>\n</html>');
    page.instructions = buildInstructions(id,name,html,origin+'/'+file);
    register(file,html.replace('{{metadata}}',()=>metadata(page)+'\n<link rel="stylesheet" href="../lib/circuit.css">')
      .replace('<footer>',()=>panel+'<footer>'));
    items.push({name,path:file});
    cards.push(`<section><h2>${link(dir,file,name)}</h2><p>${escape(description)}</p>
${link(dir,file,'Build guide',' class="btn primary"')} ${link(dir,path,'Parts list and 3D model',' class="btn"')}</section>`);
  }
  article({path:dir,items,title:'Robot Build Guides – Assembly, Wiring & Code | Deck2000',
    description:'Build a rover, hopping robot, biped or quadruped. Find illustrated instructions, parts lists, wiring and code.',
    crumbs:[['Models',menuPaths.models]],picture:image('rat01')},'models','<h1>Robot build guides</h1>'+cards.join('\n'));
}

// The same slug identifies a board in URLs, filters and saved previews.
const controllerIds = new Map();
for (const host of hosts) {
  const key = slug(entries[host.id].wire);
  if (controllerIds.has(key)) throw Error('Controller slug '+key+' shared by '+controllerIds.get(key)+' and '+host.id);
  controllerIds.set(key,host.id);
  for (const device of devices) {
    for (const input of device.wiring.options) pair(host,device,input);
  }
}
for (const item of electronics) previewOptions(item);
publishPinouts({entries,boardFor,article,navigation,output,image,escape,link,anchor,manual});
manual.publish();
publishCollections();
for (const data of pairPages.values()) wiringGuide(data);
wiringIndex();
buildGuides();
circuitPages.write();
output.set('lib/breadboard-parts.js',require('./breadboard_parts.cjs')(WiringArt,boardFor,entries));
const storageScripts=['lib/resources.js','lib/workspace/vfs.js','lib/workspace/files.js'];
const designScripts=['lib/design-store.js','lib/design-recovery.js'];
const circuitScripts=['lib/pages.js','lib/circuit.js','lib/capabilities.js','circuits/catalog.js','lib/board-geometry.js','lib/circuit-connections.js','lib/axial-resistor.js','lib/potentiometer.js','lib/component-generators.js','lib/component-configurator.js','lib/board.js','lib/breadboard-parts.js','lib/placement.js','lib/edit-history.js','lib/circuit-session.js','lib/board-contacts.js','lib/board-view.js','lib/board-canvas.js','lib/model-simulations.js','lib/circuit-templates.js','lib/circuit-creation.js'];
circuitScripts.push('lib/circuit-wires.js','lib/circuit-tools.js','lib/circuit-parts.js','lib/circuit-inspector.js',
  'lib/model-session.js','lib/workbench-tools.js','lib/laboratory.js','lib/laboratory-view.js','lib/circuit-perspectives.js','lib/circuit-workspace.js');
// Compile page-specific panels into the same offline board. Slot contents
// are trusted source fragments, never read from a project or a URL.
function withSimulator(file) {
  const fragment=name=>read('../tools/workspace/'+name);
  const source=fragment(file);
  if (!source.includes('{{CIRCUIT_WORKSPACE}}')) return source;
  const mode={'simulation.html':'workbench','ide.html':'studio'}[file];
  const workbench=mode==='workbench';
  const slots={
    COMPONENTS:'{{COMPONENTS}}',CONNECTIONS:'{{CONNECTIONS}}',CHECKS:'{{CHECKS}}',SIMULATOR:'{{SIMULATOR}}',
    HISTORY:fragment('circuit-history.html').trim(),MODE:mode,LAYOUT_CLASS:workbench?'wb-grid':'studio-layout',
    STAGE_CLASS:workbench?'wb-pane':'board-pane',
    TOOLS_CLASS:workbench?'wb-section':'studio-wiring',
    MECHANICS:fragment('mechanics.html').trim(),LABORATORY:fragment('laboratory.html').trim()
  };
  const shell=fragment('circuit-workspace.html');
  const takeSlots=markup=>markup.replace(/<template data-slot="(\w+)">([\s\S]*?)<\/template>\s*/g,(_,name,html)=>{
    if (Object.hasOwn(slots,name) || !shell.includes('{{'+name+'}}'))
      throw Error(file+' · invalid or duplicate circuit slot '+name);
    slots[name]=html.trim();
    return '';
  });
  const page=takeSlots(source);
  const simulator=takeSlots(fragment('simulator.html').replace('{{JOINT_FIELDS}}',()=>jointFields('sim')));
  for (const name of ['MODEL_PREVIEW','RIGID','WORLD'])
    if (!slots[name]) throw Error('Missing simulator slot '+name);
  const board=shell.replace(/\{\{(\w+)\}\}/g,(_,name)=>slots[name]??'').replace(/^[ \t]+$/gm,'');
  for (const name of ['COMPONENTS','CONNECTIONS','CHECKS','SIMULATOR'])
    if (board.split('{{'+name+'}}').length!==2) throw Error(file+' requires one '+name+' slot');
  const panel=simulator.replace(/^[ \t]*\{\{PROGRAM_EDITOR\}\}/m,
    ()=>mode==='studio'?'':fragment('program-editor.html').trim());
  const assembled=page.trimEnd().replace('{{CIRCUIT_WORKSPACE}}',()=>board);
  if (assembled.split('{{TRANSPORT}}').length!==2) throw Error(file+' requires one simulation toolbar');
  return assembled.replace('{{TRANSPORT}}',()=>fragment('circuit-transport.html').trim())
    .replace('{{COMPONENTS}}',()=>fragment('circuit-parts.html').trim())
    .replace('{{CONNECTIONS}}',()=>fragment('circuit-connections.html').trim())
    .replace('{{CHECKS}}',()=>fragment('circuit-inspector.html').trim())
    .replace('{{SIMULATOR}}',()=>panel)
    .replace('{{PROGRAM_ACTIONS}}',()=>fragment('program-actions.html').trim());
}
// Render the standard header without an active menu item. These tools have
// no incoming links, public catalog entries, sharing images or sitemap URLs.
for (const [file,tool,name,description] of [
  ['explorer.html','explorer','File explorer','Manage, preview and back up the files saved in this browser.'],
  ['ide.html','code-studio','Code Studio','Edit local files and Arduino sketches in the browser and recover saved drafts.']
]) {
  const title = name+' | Deck2000';
  const studio=tool==='code-studio';
  const page = {path:file,title,description,noindex:true,
    social:{'og:type':'website','og:site_name':'Deck2000','og:title':title,'og:description':description,
      'og:url':origin+'/'+file,'twitter:card':'summary','twitter:title':title,'twitter:description':description},
    webApp:{className:'workspace',styles:[...(studio?['designs','laboratory']:[]),'workspace/workspace','workspace/vfs-editor','workspace/'+tool]}};
  const scripts = storageScripts.concat(['vfs-browser','vfs-editor',
    ...(studio?['studio-workspace','studio-state']:[])].map(id=>'lib/workspace/'+id+'.js'));
  if (studio) scripts.push(...designScripts,...circuitScripts,'lib/workspace/studio-simulation.js');
  scripts.push('lib/workspace/'+tool+'.js');
  const content = withSimulator(file)+scripts.map(script=>
    '<script defer src="'+script+'"'+(script.endsWith('/vfs.js')?' data-vfs-workspace':'')+'></script>').join('\n');
  const html = layout(page,'',content);
  output.set(file,html.replace('<!doctype html>', '<!doctype html>\n'+generated).replace('<html lang="en">',htmlRoot));
}
impressum();
for (const [key,library] of Object.entries(catalog)) {
  grid(key);
  for (const item of library.entries) detail(key,item);
}
// One shared frame keeps the same menu available offline without JavaScript.
// Each link opens a full page in the parent window.
output.set('lib/menu.html',`<!doctype html>
${generated}
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Deck2000 navigation</title>
<base target="_top">
<link rel="stylesheet" href="library.css">
</head>
<body class="static-menu">
<header>${menuMarkup('../',origin)}</header>
</body>
</html>
`);

// Keep the root outside the sitemap. Relative navigation also works on disk.
output.set('index.html',`<!doctype html>
${generated}
${htmlRoot}
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(sections.models.title)}</title>
<link rel="canonical" href="${origin}/${home}">
${socialTags(sections.models.social)}
<meta http-equiv="refresh" content="0; url=${home}">
</head>
<body>
<p>Continue to ${anchor(home,'Deck2000 Models')}.</p>
</body>
</html>
`);

// Share the viewer markup and script order without duplicating them in
// every article. The bundle is loaded only for inspection and editing.
const copyButton = template.match(/<button class="btn copy-link"[\s\S]*?<\/button>/)[0];
const viewerTemplate = template.slice(template.indexOf('<div id="toast"'));
const viewerControls = viewerTemplate.slice(0,viewerTemplate.indexOf('<script defer src='));
const controls = '<div hidden><div id="list"></div><div class="filters">'+copyButton+'</div></div>'+viewerControls;
// The grid loads resources.js directly. Article viewers and personal
// models already loaded it before starting the shared library.
const scripts = [...viewerTemplate.matchAll(/<script defer src="([^"]+)"/g)]
  .map(match=>match[1]).filter(file=>file!=='lib/resources.js');
const [start,createCatalog] = template.match(/mountLibrary\((DeckCatalog\.create\([\s\S]*?\}\))\);/);
// Both personal circuit URLs render the same workspace. Only the gallery
// entry includes the grid and creation dialog. Studio embeds the board.
const workbenchStyles=['designs','workspace/vfs-editor','laboratory','workbench'];
const workbenchScripts=[...circuitScripts,'lib/object-navigation.js','lib/measurement-view.js','lib/twin-view.js','lib/workbench.js'];
const workbench=heading=>withSimulator('simulation.html')
  .replaceAll('{{HEADING}}',heading)
  .replace('{{TWIN}}',()=>read('../tools/workspace/twin.html'))
  .replace('{{MEASUREMENTS}}',()=>read('../tools/workspace/measurements.html'));
// The optional model panel is shipped as a classic script for file://.
// Compile it from the very same controls and dependencies as My Circuits.
output.set('lib/model-bench.js','// Generated by tools/generate_pages.cjs'+'\nconst DeckModelBench='+JSON.stringify({
  html:workbench('h2'),styles:workbenchStyles,provided:scripts,
  storage:[...storageScripts.slice(1),...designScripts],scripts:workbenchScripts
})+';\n');
// Personal designs have two stable, offline entry points. No user data goes
// into the published catalog, structured data or sitemap.
for (const kind of ['models','circuits']) {
  const key = 'user_'+kind, models = kind==='models';
  const page = {path:menuPaths[key],noindex:true,title:models?'My Models | Deck2000':'My Circuits | Deck2000',
    webApp:{className:'design-page',styles:models?['editor','designs']:workbenchStyles},
    picture:image(models?'cube':'electronics_mb102_breadboard'),
    description:models?'Create and edit personal 3D assemblies from Deck2000 parts and models in this browser.':
      'Build personal breadboard circuits with Deck2000 electronics and editable copies of wiring diagrams in this browser.'};
  const main = read('../tools/workspace/designs.html').replaceAll('{{kind}}',kind)
    .replace('{{heading}}',models?'My models':'My circuits')
    .replace('{{intro}}',models?'Start with a component or make a copy of an assembly.':
      'Start with a breadboard or make a copy of a wiring diagram.');
  const includes = [...storageScripts,...designScripts,'lib/designs.js',
    ...(models?scripts:[...workbenchScripts,'lib/circuit-gallery.js'])];
  const boot = models ? 'mountLibrary('+createCatalog+',DeckDesigns.models);' : 'DeckDesigns.circuits();';
  const body = main + (models ? viewerControls :
    '<div id="wb-shell" hidden>'+workbench('h2')+'</div>') +
    includes.map(file=>'<script defer src="'+file+'"'+(file.endsWith('/vfs.js')?' data-vfs-workspace':'')+'></script>').join('\n')+
    '\n<script>document.addEventListener("DOMContentLoaded",()=>{'+boot+'},{once:true});</script>';
  const html = layout(page,key,body);
  editors.add(page.path);
  register(page.path,html);
}
// The workbench belongs to My Circuits. Only the empty application shell
// is published. A project ID resolves inside this browser's workspace.
{
  const page={path:'simulation.html',noindex:true,title:'Circuit workspace | Deck2000',
    webApp:{className:'design-page workbench',styles:workbenchStyles},
    picture:image('electronics_mb102_breadboard'),
    description:'Inspect personal circuits, mechanical assemblies, controller programs and virtual instruments together, then review and replay a simulation in this browser.'};
  const includes=[...storageScripts,...designScripts,...workbenchScripts];
  const body=workbench('h1')+includes.map(file=>
    '<script defer src="'+file+'"'+(file.endsWith('/vfs.js')?' data-vfs-workspace':'')+'></script>').join('\n');
  editors.add(page.path);
  register(page.path,layout(page,'user_circuits',body));
}
output.set('lib/interactive.js','// Generated by tools/generate_pages.cjs\n'+
  'loadViewer('+JSON.stringify(controls)+','+JSON.stringify(scripts)+',()=>{\n'+start+'});\n');

output.set('lib/pages.js','// Generated by tools/generate_pages.cjs\nconst DeckPages = '+
  JSON.stringify({origin,sections,entries,massGroups,previews:gridPreviews})+';\n');
function sitemapEntry(dir) {
  const url = origin+'/'+dir;
  const images = new Set();
  for (const [,src] of output.get(dir).matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g))
    images.add(new URL(src,url).href);
  // The interactive diagrams are inline SVGs. Give crawlers the same standalone
  // drawings that the guide offers for download, including all later steps.
  for (const picture of pairPages.get(dir)?.pictures || []) images.add(origin+'/'+picture.path);
  for (const [,src] of output.get(dir).matchAll(/<a href="([^"]+\.svg)"[^>]*\bdownload\b/g))
    images.add(new URL(src,url).href);
  if (images.size>1000) throw Error('Too many sitemap images for '+dir);
  const tags = [...images].map(src=>'    <image:image><image:loc>'+escape(src)+'</image:loc></image:image>');
  return ['  <url><loc>'+escape(url)+'</loc>',...tags,'  </url>'].join('\n');
}
output.set('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[...urls].filter(dir=>!editors.has(dir)).sort().map(sitemapEntry).join('\n')}
</urlset>\n`);
output.set('robots.txt','User-agent: *\nAllow: /\n\nSitemap: '+origin+'/sitemap.xml\n');

const check = process.argv.includes('--check');
function update(file,value) {
  const target = path.join(docs,file);
  if (fs.existsSync(target) && value!=null && fs.readFileSync(target).equals(Buffer.from(value))) return;
  if (check) throw Error('Stale generated file: '+file);
  if (value==null) {
    fs.unlinkSync(target);
    const folder = path.dirname(target);
    if (file.endsWith('/index.html') && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
  }
  else {
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,value);
  }
}
// Only remove pages bearing our marker and generated diagram assets.
for (const file of fs.readdirSync(docs,{recursive:true})) {
  if (output.has(file)) continue;
  if ((/^circuits\/[a-z0-9_-]+\.js$/.test(file) && read(file).startsWith('// Generated circuit data.')) ||
      (file.endsWith('.html') && read(file).includes(generated)) ||
      (/^pinouts\/diagrams\/[a-z0-9-]+\.svg$/.test(file) && read(file).includes('class="pin-map"')) ||
      /^wiring\/diagrams\/[a-z0-9-]+-[a-f0-9]{16}\.svg$/.test(file)) update(file,null);
}
for (const [file,value] of output) update(file,value);
console.log(`${urls.size} pages, ${Object.keys(entries).length} entries, ${pairPages.size} distinct wiring guides, ${collections.length} collections, ${drawingPaths.size} drawings.`);
