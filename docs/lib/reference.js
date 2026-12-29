'use strict';

// Load the same viewer and editor as the grid only on demand. Classic
// scripts work from a checkout without fetch, a server or a second window.
const viewerRoot = new URL('../',document.currentScript.src);
// Static articles only bootstrap the application when an inspector needs it.
let resources;
const boardChooser=document.getElementById('choose-board');
if (boardChooser) {
  const choices=boardChooser.querySelectorAll('a');
  function markBoard() {
    const target=document.querySelector(':target');
    const topic=target?.closest('details.program-source');
    if (topic) topic.open=true;
    const active=target?.closest('.board-manual') || document.querySelector('.board-manual');
    for (const choice of choices) {
      if (choice.hash==='#'+active.id) choice.setAttribute('aria-current','location');
      else choice.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange',markBoard);
  markBoard();
}
function viewerResources() {
  return resources??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('lib/resources.js',viewerRoot);
    script.onload=()=>resolve(DeckResources);
    script.onerror=()=>reject(Error('Cannot load '+script.src));
    document.head.append(script);
  }).catch(error=>{resources=null;throw error;});
}
// Read the actual published listing so downloads and visible code agree.
const exampleFile=document.querySelector('[data-example-file]');
if (exampleFile) {
  const code=document.querySelector('#example-code + pre code');
  exampleFile.hidden=!code;
  exampleFile.onclick=async()=>{
    try {
      const files=await viewerResources();
      files.download(exampleFile.dataset.exampleFile,new Blob([code.textContent+'\n'],{type:'text/plain;charset=utf-8'}));
    } catch {
      exampleFile.textContent='Download unavailable. Copy the code below.';
    }
  };
}
function viewerError(error) {
  console.error(error);
  const notice = document.createElement('p');
  notice.className = 'notice';
  notice.setAttribute('role','alert');
  notice.textContent = 'The interactive viewer could not load. Reload the page to try again.';
  document.querySelector('.reference').prepend(notice);
}
function loadViewer(controls,scripts,start) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('lib/editor.css',viewerRoot);
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend',controls);
  DeckResources.scripts(scripts).then(start).catch(viewerError);
}
if (document.querySelector('.reference[data-mode]')) {
  viewerResources().then(r=>r.script('lib/interactive.js')).catch(viewerError);
} else if (document.querySelector('.reference .object-nav, #diagrams')) {
  // The generated links and breadcrumbs work independently of this enhancement.
  const navigation=document.createElement('script');
  navigation.src=new URL('lib/object-navigation.js',viewerRoot);
  navigation.onload=()=>DeckObjectNavigation.reference();
  document.head.append(navigation);
}

// The guide already contains the drawings, pin tables and download links.
// Enhance them in place without loading a model or the electronics catalog.
function enableDiagrams(stage) {
  const sheets = [...stage.querySelectorAll('figure')];
  const toolbar = document.createElement('div');
  toolbar.className = 'sheet-tools';
  stage.prepend(toolbar);
  const button = (text,label,action)=>{
    const control = document.createElement('button');
    control.className = 'btn';
    control.textContent = text;
    control.setAttribute('aria-label',label);
    control.title = label;
    control.onclick = action;
    toolbar.append(control);
    return control;
  };
  let step = 0, zoom = 1;
  const previous = button('‹','Previous wiring step',()=>show(step-1));
  const select = document.createElement('select');
  select.setAttribute('aria-label','Wiring step');
  sheets.forEach((figure,i)=>{
    const label = figure.querySelector('svg').getAttribute('aria-label').split(' · ')[0];
    select.add(new Option((i+1)+' / '+sheets.length+' · '+label,i));
  });
  select.onchange = ()=>show(select.selectedIndex);
  toolbar.append(select);
  const next = button('›','Next wiring step',()=>show(step+1));
  if (sheets.length===1) previous.hidden = select.hidden = next.hidden = true;
  const smaller = button('−','Zoom out',()=>resize(zoom-.5));
  const larger = button('+','Zoom in',()=>resize(zoom+.5));
  button('Fit','Fit diagram',()=>resize(1));
  function resize(value) {
    zoom = value;
    const frame = sheets[step].querySelector('.sheet');
    frame.querySelector('svg').style.width = zoom*100+'%';
    frame.scrollLeft = (frame.scrollWidth-frame.clientWidth)/2;
    frame.scrollTop = (frame.scrollHeight-frame.clientHeight)/2;
    smaller.disabled = zoom===1;
    larger.disabled = zoom===4;
  }
  function show(index) {
    step = index;
    sheets.forEach((sheet,i)=>sheet.hidden = i!==step);
    select.selectedIndex = step;
    previous.disabled = !step;
    next.disabled = step===sheets.length-1;
    resize(1);
  }
  if (sheets.length>1) {
    // Capture the unmodified SVGs before adding zoom or selection state.
    const drawings = sheets.map(figure=>figure.querySelector('svg').outerHTML);
    button('All SVG','Download all wiring steps as SVG',()=>{
      const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${600*sheets.length}">`+
        drawings.map((svg,i)=>`<g transform="translate(0 ${i*600})">${svg}</g>`).join('')+'</svg>';
      const link = document.createElement('a');
      link.download = location.pathname.split('/').pop().replace(/\.html$/,'.svg');
      link.href = URL.createObjectURL(new Blob([doc],{type:'image/svg+xml'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  }
  function highlight(target) {
    const trace = target.closest('.trace');
    const old = stage.querySelector('[aria-pressed=true]');
    old?.setAttribute('aria-pressed','false');
    if (trace && trace!==old) trace.setAttribute('aria-pressed','true');
  }
  stage.querySelectorAll('.trace').forEach(trace=>trace.setAttribute('aria-pressed','false'));
  stage.onclick = event=>{
    if (event.target.closest('.sheet')) highlight(event.target);
  };
  stage.onkeydown = event=>{
    if (event.target.closest('.trace') && ['Enter',' '].includes(event.key)) {
      event.preventDefault();
      highlight(event.target);
    }
  };
  // A direct link to a later drawing must reveal it even after the
  // interactive viewer has hidden every sheet except the current one.
  function showLinkedSheet() {
    const index = sheets.findIndex(sheet=>'#'+sheet.id===location.hash);
    if (index<0) return false;
    show(index);
    stage.scrollIntoView();
    return true;
  }
  if (!showLinkedSheet()) show(0);
  window.addEventListener('hashchange',showLinkedSheet);
}
const schematics = document.querySelector('.schematics');
if (schematics) enableDiagrams(schematics);

// A deliberate selection updates future device previews. Merely opening a
// guide (including an incompatible controller's fallback) leaves it alone.
function rememberController(controller) {
  try {
    if (controller) localStorage.setItem('deck2000.wiring.controller',controller);
    else localStorage.removeItem('deck2000.wiring.controller');
  } catch { /* All guides and previews also work with storage blocked. */ }
}
document.addEventListener('click',event=>{
  const link = event.target.closest('a[data-controller]');
  if (link) rememberController(link.dataset.controller);
});

function enableGallery(form) {
  const count = document.getElementById('count');
  const empty = document.getElementById('no-diagrams');
  const fields = ['controller','category','type'];
  const normalize = text=>text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const guides = [...document.querySelectorAll('#diagrams a')].map(card=>({
    card, text:normalize([card.dataset.search,card.dataset.category,
      ...[...card.querySelectorAll('strong,.board-name,.connection-type')].map(node=>node.textContent)].join(' '))
  }));
  function filter() {
    const words = normalize(form.elements.q.value).split(' ');
    const filters = fields.filter(key=>form.elements[key].value);
    let shown = 0;
    for (const {card,text} of guides) {
      card.hidden = !words.every(word=>text.includes(word)) ||
        !filters.every(key=>card.dataset[key]===form.elements[key].value);
      if (!card.hidden) shown++;
    }
    count.textContent = (shown===guides.length ? shown : shown+' of '+guides.length)+' guides';
    empty.hidden = shown!==0;
    form.querySelector('button').disabled = !filters.length && !form.elements.q.value;
  }
  function change() {
    filter();
    const params = new URLSearchParams();
    for (const [key,value] of new FormData(form)) if (value) params.set(key,value);
    const url = new URL(location.href);
    url.hash = params.toString();
    history.replaceState(null,'',url);
  }
  function restore() {
    const params = new URLSearchParams(location.hash.slice(1));
    for (const name of ['q',...fields]) {
      const input = form.elements[name];
      input.value = params.get(name) || '';
      if (input.selectedIndex===-1) input.selectedIndex = 0;
    }
    filter();
  }
  form.oninput = change;
  form.onchange = event=>{
    if (event.target.name==='controller') rememberController(event.target.value);
  };
  form.onsubmit = event=>event.preventDefault();
  form.onreset = event=>{
    event.preventDefault();
    for (const name of ['q',...fields]) form.elements[name].value = '';
    change();
  };
  window.addEventListener('hashchange',restore);
  window.addEventListener('pageshow',restore);
  restore();
  form.hidden = false;
}
const galleryFilters = document.getElementById('diagram-filters');
if (galleryFilters) enableGallery(galleryFilters);
