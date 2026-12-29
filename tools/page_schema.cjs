// The first JSON-LD node always describes the canonical page. A physical
// component, its reference mesh and the viewer are three distinct entities.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const formats = {STL:'model/stl',OBJ:'model/obj',JSON:'application/json'};
const context = 'https://schema.org';
const ref = id => ({'@id':id});

function createSchema({origin,home,docs,entries,breadcrumbs,sections,collections,projectLicense,previews,identity}) {
  const absolute = file => origin+'/'+file;
  const creator = {'@type':'Person','@id':absolute(identity.path)+'#'+identity.id,
    name:identity.name,url:absolute(identity.path)};
  const person = {...creator,sameAs:Object.values(identity.profiles)};
  const site = {'@type':'WebSite','@id':absolute(home)+'#website',url:absolute(home),
    name:'Deck2000',inLanguage:'en',description:sections.models.description,
    creator:person,author:ref(creator['@id']),maintainer:ref(creator['@id']),publisher:ref(creator['@id'])};

  function subject(id) {
    const {name,short,path,number,maker} = entries[id];
    const physical = path.startsWith('electronics/') || path.startsWith('construction/');
    const url = absolute(path);
    return {'@type':physical?'Product':'3DModel','@id':url+(physical?'#product':'#model'),
      name,url,...(short!==name && {alternateName:short}),...(number && {identifier:number}),
      ...(maker && {brand:{'@type':'Brand',name:maker}})};
  }

  function object(page,{item,files}) {
    const entity = page.about = subject(item.id);
    const product = entity['@type']==='Product';
    const model = product ? {'@type':'3DModel','@id':entity.url+'#model',
      name:entity.name+' 3D model',about:ref(entity['@id']),url:absolute(entries[item.id].viewer)} : entity;
    if (product) {
      entity.image = page.image;
      const mass=entries[item.id].mass;
      if (mass) entity.weight={'@type':'QuantitativeValue',value:mass.grams,unitCode:'GRM',unitText:'g',description:mass.status+' sample mass'};
      entity.subjectOf = model;
      if (item.spec) entity.additionalProperty = {'@type':'PropertyValue',
        name:'Specifications',value:item.spec};
    }
    // Attribute the downloadable design separately from the hardware it depicts.
    // Mesh notes document provenance but do not necessarily grant a license.
    if (product) {
      model.creditText = item.details[0];
      const [label,file] = item.links.find(([,link])=>link.endsWith('.LICENSE.txt'));
      if (label.startsWith('CC BY')) model.license = absolute(file);
      else model.usageInfo = absolute(file);
    } else {
      model.creator = creator;
      model.license = projectLicense;
    }
    const section = entries[item.id].path.split('/')[0];
    const groups = collections.filter(group=>group.key===section && group.ids.includes(item.id));
    model.isPartOf = [sections[section],...groups].map(group=>ref(absolute(group.path)+'#webpage'));
    model.description = item.assembly?.model.description || item.description;
    model.inLanguage = 'en';
    model.image = page.image;
    model.thumbnailUrl = page.image;
    model.isAccessibleForFree = true;
    model.encoding = files.map(([file,format])=>({
      '@type':'MediaObject',name:path.basename(file),contentUrl:absolute(file),
      encodingFormat:formats[format],contentSize:fs.statSync(path.join(docs,file)).size+' bytes'
    }));
    if (item.bill && page.url===absolute(entries[item.id].path)) {
      const ids = new Set([...item.bill.parts,...item.bill.helpers].map(row=>row.id || row.part));
      page.mentions = [...ids].map(id=>ref(subject(id)['@id']));
    }
    page.mainEntity = ref(product && page.url===entity.url ? entity['@id'] : model['@id']);
  }

  function guide(page,{headline,subjects,procedures,pictures,examples,sources=[],wiring}) {
    const images = pictures.map(({path,label},i)=>{
      const step = path.startsWith('wiring/diagrams/') ? ' · Step '+(i+1)+' of '+pictures.length : '';
      return imageObject(absolute(path),label,headline+step+' · '+label);
    });
    page.primaryImageOfPage = images[0];
    const article = page.mainEntity = {'@type':'TechArticle','@id':page.url+'#article',
      mainEntityOfPage:ref(page['@id']),headline,description:page.description,inLanguage:'en',
      about:subjects.map(subject),image:images};
    if (wiring) {
      article.author = creator;
      article.dependencies = wiring.power;
      article.learningResourceType = 'Wiring guide';
      article.keywords = [wiring.controller,wiring.component,wiring.type];
      article.hasPart = wiringParts(page.url,article,procedures[0],pictures,wiring);
    } else {
      article.hasPart = procedures.map(({name,steps,description})=>({
        '@type':'HowTo',name,description,step:steps.map((step,i)=>({
          '@type':'HowToStep',position:i+1,...step
        }))
      }));
    }
    for (const example of examples) article.hasPart.push({'@type':'SoftwareSourceCode',...example,
      ...(wiring && {url:page.url+'#example-code',about:ref(article.about[0]['@id'])})});
    if (sources.length) article.citation = sources.map(([name,url])=>({'@type':'CreativeWork',name,url}));
  }

  return function schema({path:dir,title,description,picture,crumbs=[],item,files,items,instructions,privacy,pinout,programming,webApp}) {
    const url = absolute(dir);
    const page = {'@context':context,'@type':items?'CollectionPage':'WebPage','@id':url+'#webpage',
      name:title,url,description,inLanguage:'en',isPartOf:dir===home ? site : ref(site['@id'])};
    if (dir===identity.path) {
      page['@type'] = 'AboutPage';
      page.mainEntity = person;
      page.hasPart = {'@type':'WebPageElement',name:privacy.name,url:url+'#'+privacy.id,
        text:privacy.text,citation:privacy.policy};
    }
    if (picture) {
      page.image = absolute(picture);
      if (!instructions) {
        const {name,section} = previews.get(picture);
        const view = {models:'assembled '+name,parts:'3D-printable '+name,
          electronics:name+' reference model',construction:name+' reference model'}[section];
        page.primaryImageOfPage = imageObject(page.image,name+' in 3D','Angled view of the '+view+'.');
      }
    }
    if (webApp) page.mainEntity = {'@type':'WebApplication','@id':url+'#app',name:title,
      applicationCategory:'DesignApplication',browserRequirements:'JavaScript and IndexedDB',url,description};
    if (item) object(page,{item,files});
    if (pinout) {
      const {id,headline,diagram,tables,sources} = pinout;
      const drawing = imageObject(absolute(diagram),headline,pinout.intro);
      page.primaryImageOfPage = drawing;
      page.mainEntity = {'@type':'TechArticle','@id':url+'#article',mainEntityOfPage:ref(page['@id']),
        headline,description,inLanguage:'en',author:creator,learningResourceType:'Pinout',
        about:[subject(id)],image:[drawing],citation:sources.map(([name,url])=>({'@type':'CreativeWork',name,url})),
        hasPart:tables.map(({name,text},i)=>({'@type':'Table',name,
          url:url+'#pin-table-'+(i+1),text}))};
    }
    if (instructions) guide(page,instructions);
    if (programming) {
      const {headline,boards,topics}=programming;
      const steps=b=>b.steps.map((text,i)=>({'@type':'HowToStep',text,position:i+1,url:url+'#'+b.anchor+'-step-'+(i+1)}));
      page.mainEntity={'@type':'TechArticle','@id':url+'#article',mainEntityOfPage:ref(page['@id']),
        headline,description,inLanguage:'en',author:creator,learningResourceType:'Programming manual',
        about:boards.map(b=>subject(b.id)),image:[page.primaryImageOfPage],
        hasPart:[...topics.map(topic=>({'@type':'HowTo',name:topic.name,url:url+'#'+topic.anchor,
          about:boards.filter(b=>b.direct===topic.direct).map(b=>ref(subject(b.id)['@id'])),tool:topic.tools,step:steps(topic)})),
          ...boards.map(b=>({'@type':'HowTo',name:b.name,url:url+'#'+b.anchor,
            about:ref(subject(b.id)['@id']),tool:b.direct==='pico-raw-repl'?['Web Serial',b.tool]:[b.tool],step:steps(b)}))]};
    }
    if (items) page.mainEntity = {'@type':'ItemList',numberOfItems:items.length,
      itemListElement:items.map(({name,path},i)=>({'@type':'ListItem',position:i+1,name,url:absolute(path)}))};
    const graph = [page];
    if (dir!==home) {
      page.breadcrumb = ref(url+'#breadcrumb');
      graph.push({'@context':context,'@type':'BreadcrumbList','@id':page.breadcrumb['@id'],
        itemListElement:[...breadcrumbs(crumbs),[title,dir]].map(([name,target],i)=>
          ({'@type':'ListItem',position:i+1,name,item:absolute(target)}))});
    }
    return graph;
  };
}

function wiringParts(url,article,setup,pictures,{alternatives,component,blocks,troubleshooting}) {
  // Fan sizes and display layouts are alternatives. The protected-pack
  // plan uses both the battery holder and regulator.
  const tool = ({name,url})=>({'@type':'HowToTool',name,url});
  const tools = alternatives ? [tool(article.about[0]),{'@type':'HowToTool',name:component}] :
    article.about.map(tool);
  // A drawing's note describes that sheet. Setup instructions have their own
  // order and can have a different count from the drawings.
  const procedure = {'@type':'HowTo',name:article.headline,url:url+'#wiring-steps',
    description:setup.description,tool:tools,step:[
      {'@type':'HowToSection',position:1,name:'Wiring diagrams',itemListElement:
        pictures.map(({label,note},i)=>({'@type':'HowToStep',position:i+1,name:label,text:note,
          image:article.image[i].contentUrl,url:url+'#diagram-'+(i+1)}))},
      {'@type':'HowToSection',position:2,name:setup.name,url:url+'#setup',itemListElement:
        setup.steps.map(({text},i)=>({'@type':'HowToStep',position:i+1,text,url:url+'#setup-step-'+(i+1)}))}
    ]};
  const tables = blocks.map(({left,right,rows},i)=>({'@type':'Table',url:url+'#pin-table-'+(i+1),
    name:left+' / '+right,text:[[left,right],...rows].map(([a,b])=>a+'\t'+b).join('\n')}));
  const parts = [procedure,...tables];
  if (troubleshooting) parts.push({'@type':'WebPageElement',name:'Troubleshooting',
    url:url+'#troubleshooting',text:troubleshooting});
  return parts;
}

function imageObject(contentUrl,caption,description) {
  const media = {'.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
  const size = contentUrl.endsWith('.webp') ? {width:1200,height:1200} :
    contentUrl.includes('/pinouts/diagrams/') ? {width:960,height:760} :
    contentUrl.includes('/wiring/diagrams/') ? {width:960,height:600} : {};
  return {'@type':'ImageObject',contentUrl,caption,description,...size,encodingFormat:media[path.extname(contentUrl)]};
}

function codeExample({title,code}) {
  const language = title.match(/Arduino|MicroPython|Python/)?.[0];
  return {name:title,programmingLanguage:language==='Arduino' ? 'C++' : language,
    codeSampleType:'code snippet',text:code};
}

// The illustrated guides have two step layouts. Each ordered list or
// numbered card group belongs to the heading immediately above it.
function buildInstructions(id,name,html,url) {
  const plain = text => text.replace(/<[^>]+>/g,'').replaceAll('&nbsp;',' ')
    .replaceAll('&amp;','&').replace(/\s+/g,' ').trim();
  const procedures = [], examples = [], pictures = [];
  let heading;
  for (const [,title,list,grid] of html.matchAll(/<h[23][^>]*>(.*?)<\/h[23]>|<ol>([\s\S]*?)<\/ol>|<div class="grid">([\s\S]*?)\n<\/div>/g)) {
    if (title) {
      heading = plain(title);
      continue;
    }
    const steps = list ? [...list.matchAll(/<li>(.*?)<\/li>/gs)].map(([,s])=>({text:plain(s)})) :
      [...grid.matchAll(/<div><h3>(.*?)<\/h3><p>(.*?)<\/p><\/div>/gs)].map(([,label,body],i)=>{
        const title = plain(label);
        if (parseInt(title,10)!==i+1) throw Error('Unexpected assembly step in '+id);
        return {name:title.replace(/^\d+\s+/,''),text:plain(body)};
      });
    if (!heading || !steps.length) throw Error('Missing build procedure in '+id);
    procedures.push({name:heading,steps});
  }
  for (const [img] of html.matchAll(/<img [^>]+>/g)) {
    const src = img.match(/\bsrc="([^"]+)"/)[1];
    pictures.push({path:new URL(src,url).pathname.slice(1),label:plain(img.match(/\balt="([^"]*)"/)[1])});
  }
  for (const [,text] of html.matchAll(/<pre><code>(.*?)<\/code><\/pre>/gs)) {
    examples.push({codeSampleType:'code snippet',text:text.replaceAll('&lt;','<')
      .replaceAll('&gt;','>').replaceAll('&amp;','&'),...(id==='robot-duo' && {programmingLanguage:'MicroPython'})});
  }
  const sources = new Set([...html.matchAll(/href="([^"]+\.(?:ino|py))"/g)].map(m=>m[1]));
  for (const file of sources) examples.push({name:path.basename(file),url:new URL(file,url).href,
    programmingLanguage:file.endsWith('.ino')?'C++':id==='robot-duo'?'MicroPython':'Python',codeSampleType:'script'});
  return {headline:name+' Build Guide',subjects:[id],procedures,examples,pictures};
}

module.exports = {createSchema,buildInstructions,codeExample};
