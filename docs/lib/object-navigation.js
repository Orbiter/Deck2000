'use strict';

// All destinations come from the site's own links. The tab remembers only
// the originating card, filter state and position, never a redirect URL.
const DeckObjectNavigation=(()=>{
  const labels={models:'Models',parts:'Parts',user_models:'My Models',user_circuits:'My Circuits',
    construction:'Construction',electronics:'Electronics',wiring:'Wiring'};
  const byId=id=>document.getElementById(id);
  const primary=e=>!e.defaultPrevented && !e.button && !e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey;
  function element(tag,style,label) {
    const node=document.createElement(tag);
    if (style) node.className=style;
    if (label) node.textContent=label;
    return node;
  }
  function save(key,value) {
    try {sessionStorage.setItem('deck2000.'+key,JSON.stringify(value));} catch {}
  }
  function read(key) {
    try {return JSON.parse(sessionStorage.getItem('deck2000.'+key));} catch {return null;}
  }

  // Record before a card handler navigates, including clicks on the canvas.
  function remember(section,id,card,filters={}) {
    const state={section,id,hash:location.hash,top:card.getBoundingClientRect().top,...filters};
    save('origin.'+section,state);
    try {history.replaceState({...history.state,gallery:state},'');} catch {}
  }
  function origin(section,id) {
    const state=read('origin.'+section);
    if (state?.id===id && state.section===section && typeof state.hash==='string') return state;
  }
  function returnToGallery(section,id) {
    save('return.'+section,origin(section,id)||null);
  }
  function returning(section) {
    const pending=read('return.'+section);
    if (pending) save('return.'+section,null);
    const state=pending || history.state?.gallery;
    if (state?.section===section && state.hash===location.hash && Number.isFinite(state.top)) return state;
  }
  function restore(state,card) {
    if (!card || card.hidden) return;
    requestAnimationFrame(()=>{
      if (!card.isConnected || card.hidden) return;
      const top=card.getBoundingClientRect().top;
      window.scrollBy(0,top-state.top);
      card.classList.add('returned-card');
      const focus=card.matches('a')?card:card.querySelector('h2 a');
      focus?.focus({preventScroll:true});
      card.addEventListener('focusout',()=>card.classList.remove('returned-card'),{once:true});
    });
  }

  // A model link requests one launch. Retain the build, gallery history
  // and any return circuit when the workspace takes over the request.
  function consumeSimulation() {
    const url=new URL(location.href), params=new URLSearchParams(url.hash.slice(1));
    if (params.get('simulate')!=='1') return false;
    params.delete('simulate');
    url.hash=params;
    try {history.replaceState(history.state,'',url);} catch {} // Restricted file origins.
    return true;
  }

  function bindSearch(input) {
    document.addEventListener('keydown',e=>{
      if (e.key!=='/' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
          e.target.isContentEditable || e.target.matches('input,textarea,select') ||
          document.querySelector('dialog[open],.expanded')) return;
      e.preventDefault();
      input.focus();
    });
  }

  function tabs(items) {
    const nav=element('nav','object-nav');
    nav.setAttribute('aria-label','Object pages');
    for (const [label,target,current] of items) {
      const link=typeof target==='string'?element('a'):target;
      link.textContent=label;
      if (typeof target==='string') link.href=target;
      if (current) link.setAttribute('aria-current','page');
      nav.append(link);
    }
    return nav;
  }
  function bar({section,id,title,nav,status,back,fullscreen=false}) {
    const row=element('div','object-bar');
    const home=byId('nav-'+section);
    const state=origin(section,id);
    const url=new URL(home.href);
    if (state) url.hash=state.hash;
    const link=back || element('a');
    link.classList.add('object-back');
    link.textContent='← '+labels[section];
    if (!back) link.href=url.href;
    link.addEventListener('click',e=>{
      if (primary(e)) save('return.'+section,state||null);
    });
    const text=element('strong','object-title',title);
    text.title=title;
    row.append(link,text);
    if (status) {
      status.classList.add('object-status');
      row.append(status);
    }
    row.append(nav);
    if (fullscreen) {
      const toggle=element('button','object-fullscreen');
      toggle.type='button';
      toggle.setAttribute('aria-controls','detail');
      function full(value) {
        document.body.toggleAttribute('data-fullscreen',value);
        toggle.setAttribute('aria-pressed',String(value));
        toggle.title=toggle.textContent=value?'Exit fullscreen':'Fullscreen';
        toggle.setAttribute('aria-label',toggle.title);
      }
      full(false);
      toggle.onclick=()=>full(!document.body.hasAttribute('data-fullscreen'));
      row.append(toggle);
    }
    return row;
  }

  // The dialog that owns focus always gets first refusal. An explicit
  // fullscreen exit leaves the current selection, camera and draft intact.
  document.addEventListener('keydown',e=>{
    if (e.key!=='Escape' || !document.body.hasAttribute('data-fullscreen') ||
        document.querySelector('dialog[open]')) return;
    e.preventDefault();
    e.stopPropagation();
    byId('detail').querySelector('.object-fullscreen').click();
  },true);

  // The model and an embedded circuit can both own queued writes.
  // One handler must wait for all of them before following a page link.
  const writers=new Set();
  async function follow(e) {
    const link=e.target.closest('a[href]');
    if (!link || !primary(e) || link.target || link.hasAttribute('download') ||
        !link.closest('.site-header,.object-bar')) return;
    const pending=[...writers].filter(session=>session.guarded);
    if (!pending.length) return;
    const target=link.href;
    e.preventDefault();
    await Promise.all(pending.map(session=>session.flush()));
    if (pending.every(session=>writers.has(session)) && ![...writers].some(session=>session.guarded))
      location.assign(target);
  }
  function protect(session) {
    writers.add(session);
    if (writers.size===1) document.addEventListener('click',follow);
    return ()=>{
      writers.delete(session);
      if (!writers.size) document.removeEventListener('click',follow);
    };
  }

  function reference() {
    const section=document.querySelector('.site-header').dataset.section;
    const grid=byId('diagrams');
    if (grid) {
      grid.addEventListener('click',e=>{
        const link=e.target.closest('a');
        if (link && primary(e)) remember(section,link.pathname,link);
      });
      const saved=returning(section);
      if (saved) restore(saved,[...grid.querySelectorAll('a')].find(a=>a.pathname===saved.id));
      return;
    }
    const main=document.querySelector('main.reference');
    const original=main.querySelector('.object-nav');
    const wiring=byId('wiring-steps');
    let nav=original;
    if (wiring) {
      const items=[['Diagram','wiring-steps'],['Connections','pin-table-1'],['Setup','setup'],['Code','example-code']]
        .filter(([,target])=>byId(target));
      nav=tabs(items.map(([name,target])=>[name,'#'+target]));
      const select=()=>{
        const id=location.hash.slice(1);
        for (const link of nav.children) {
          if (link.hash==='#'+(items.some(([,key])=>key===id)?id:items[0][1])) link.setAttribute('aria-current','location');
          else link.removeAttribute('aria-current');
        }
      };
      select();
      window.addEventListener('hashchange',select);
    }
    const id=wiring?location.pathname:original.querySelector('a').pathname;
    const title=main.querySelector('h1').textContent.trim();
    main.before(bar({section,id,title,nav}));
    // Keep the generated breadcrumbs available without JavaScript.
    const crumbs=main.querySelector('.crumbs');
    if (!wiring && crumbs && !crumbs.querySelector('a[href$="pinouts.html"]')) crumbs.hidden=true;
  }
  return {bar,tabs,bindSearch,remember,returning,returnToGallery,restore,consumeSimulation,protect,reference};
})();
