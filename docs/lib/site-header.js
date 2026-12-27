'use strict';

// One header for the grids, detail pages, viewers, editors and wiring guides.
// The generator also renders it once for browsers with scripting disabled.
const DeckHeader = (() => {
  const repository = 'https://github.com/Orbiter/Deck2000';
  const paths = {
    models:'deck2000_models.html', parts:'deck2000_parts.html',
    user_models:'user_models.html', user_circuits:'user_circuits.html', construction:'construction.html',
    electronics:'electronics.html', wiring:'wiring.html'
  };

  function markup(base,origin) {
    const link = key => `href="${base}${paths[key]}" id="nav-${key}" data-view="${key}"`;
    return `
  <div class="wrap">
    <div class="brand">
      <svg viewBox="0 0 40 40" aria-hidden="true" fill="none" style="stroke:none;fill:currentColor">
        <path fill-rule="evenodd" d="M20 1 39 11 20 21 1 11ZM20 7 12.5 11 20 15 27.5 11Z"/>
        <path d="M1 15.5 20 25.5 39 15.5V22L20 32 1 22Z M1 26 20 36 39 26V30L20 40 1 30Z"/>
      </svg>Deck<span>2000</span>
      <div class="brand-info">
        <small>Cyberdecks &amp; Robotics</small>
        <a href="${origin}/${paths.models}" target="_blank" rel="noopener">${origin}</a>
      </div>
    </div>
    <nav class="sections" aria-label="Main navigation">
      <div class="section-group" role="group" aria-labelledby="designs-label">
        <span id="designs-label">Deck2000 designs</span>
        <a ${link("models")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>Models
        </a>
        <a ${link("parts")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 21 7v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/></svg>Parts
        </a>
      </div>
      <div class="section-group" role="group" aria-labelledby="personal-label">
        <span id="personal-label">My Designs</span>
        <a ${link("user_models")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5ZM3 7v10l9 5V12m9-5v5M15 20l5-5 2 2-5 5h-2Z"/></svg>Models
        </a>
        <a ${link("user_circuits")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="3"/><circle cx="7" cy="8" r="1.5"/><circle cx="17" cy="16" r="1.5"/><path d="M7 10v6h4l2-8h4v6"/></svg>Circuits
        </a>
      </div>
      <div class="section-group" role="group" aria-labelledby="components-label">
        <span id="components-label">Third-party components</span>
        <a ${link("construction")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.7 6.3a6 6 0 0 1-7.5 7.5l-7.4 7.4a2.83 2.83 0 0 1-4-4l7.4-7.4a6 6 0 0 1 7.5-7.5L14 6v2l2 2h2Z"/></svg>Construction
        </a>
        <a ${link("electronics")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/></svg>Electronics
        </a>
      </div>
      <div class="section-group guide-group" role="group" aria-labelledby="guides-label">
        <span id="guides-label">Guides</span>
        <a ${link("wiring")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="4" cy="6" r="2"/><circle cx="20" cy="18" r="2"/><path d="M6 6h9l5 5M18 18H9l-5-5M4 13v-2m16 0v2"/></svg>Wiring
        </a>
      </div>
    </nav>
    <div class="head-actions">
      <button id="theme" type="button" aria-label="Dark mode" aria-pressed="false">
        <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.5 1.5m12.6 12.6 1.5 1.5m0-15.6-1.5 1.5M5.7 18.3l-1.5 1.5"/></svg>
        <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/></svg>
      </button>
      <a class="github-link" href="${repository}" target="_blank" rel="noopener" aria-label="Deck2000 on GitHub"></a>
    </div>
  </div>`;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {paths,markup,repository};
    return;
  }

  const script = document.currentScript;
  const header = script.parentElement;
  const base = new URL('../',script.src).href;
  const origin = new URL(document.querySelector('link[rel=canonical]').href).origin;
  header.insertAdjacentHTML('afterbegin',markup(base,origin));
  function select(key) {
    header.dataset.section = key;
    for (const link of header.querySelectorAll('.sections a')) {
      if (link.dataset.view === key) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
  select(header.dataset.section);

  // Keep the entire menu available to the no-script frame. Only the live
  // header folds down on small screens and short landscape displays.
  const sections=header.querySelector('.sections');
  const menu=document.createElement('button');
  menu.type='button';
  menu.id='menu-toggle';
  menu.textContent='Menu';
  sections.id='main-sections';
  menu.setAttribute('aria-controls',sections.id);
  sections.before(menu);
  header.classList.add('site-header');
  function showMenu(open) {
    menu.setAttribute('aria-expanded',String(open));
    header.toggleAttribute('data-menu-open',open);
  }
  showMenu(false);
  menu.onclick=()=>showMenu(!header.hasAttribute('data-menu-open'));
  sections.addEventListener('click',()=>showMenu(false));
  function outside(e) {
    if (!header.contains(e.target)) showMenu(false);
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  header.addEventListener('keydown',e=>{
    if (e.key==='Escape' && header.hasAttribute('data-menu-open')) {
      e.preventDefault();
      showMenu(false);
      menu.focus();
    }
  });
  window.addEventListener('pageshow',()=>showMenu(false));

  const themeButton = header.querySelector('#theme');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try { choice = localStorage.getItem('deck2000.theme'); } catch { /* Storage may be blocked. */ }
  function applyTheme() {
    const mode = choice || (systemTheme.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = mode;
    themeButton.setAttribute('aria-pressed',mode==='dark');
    themeButton.title = mode==='dark' ? 'Switch to light mode' : 'Switch to dark mode';
    document.dispatchEvent(new Event('deck2000-theme'));
  }
  applyTheme();
  themeButton.onclick = () => {
    choice = document.documentElement.dataset.theme==='dark' ? 'light' : 'dark';
    applyTheme();
    try { localStorage.setItem('deck2000.theme',choice); } catch { /* Keep this session's choice. */ }
  };
  systemTheme.onchange = () => { if (!choice) applyTheme(); };
  return {select};
})();
