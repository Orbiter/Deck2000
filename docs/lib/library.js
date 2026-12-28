'use strict';

function mountLibrary(catalogs, personal) {
  const $ = selector => document.querySelector(selector);
  const list = $('#list'), query = $('#query'), types = $('#types');
  const detail = $('#detail');
  const navigation=DeckObjectNavigation;
  // Personal cards are mounted inside the gallery template. Keep the
  // workspace and header as siblings even when their page is hidden.
  document.querySelector('header').after(detail);
  if (personal) document.body.append($('#picker'),$('#navigation-help'));
  const partsById = new Map(catalogs.parts.entries.map(item => [item.id,item]));
  const references = new Map([...catalogs.construction.entries, ...catalogs.electronics.entries]
    .map(item => [item.id,item]));
  const electronicGroups = new Set(catalogs.electronics.entries.map(item => item.group));
  const picker = createPicker();
  const facets = new Map();
  const root = new URL('../',document.querySelector('script[src$="lib/library.js"]').src);
  const local = location.protocol === 'file:';
  const article = $('main.reference')?.dataset;
  const pageURL = path => new URL(path,root).href;
  const entryURL = id => pageURL(DeckPages.entries[id].path);
  const defaultSection = () => Object.keys(catalogs).find(key =>
    location.pathname === new URL(DeckPages.sections[key].path,root).pathname) || 'models';
  // Real files handle direct links, reloads and navigation from file://.
  // On the web the four sibling grids can share the running viewer.
  if (!local && !article && !personal) for (const link of document.querySelectorAll('.sections a')) {
    if (!catalogs[link.dataset.view]) continue;
    link.addEventListener('click',event => {
      // Use the ordinary document navigation and unload protection while
      // an embedded controller program or trial circuit may have edits.
      if (workspace?.connected || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (location.href !== link.href) {
        history.pushState(null,'',link.href);
        restoreNavigation();
      }
    });
  }
  let section, library, format, expanded, workspace, toastTimer;
  let rows = [], editingSearch = false;

  if (!personal && !article) list.addEventListener('click',e=>{
    if (expanded || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const card=e.target.closest('article');
    const title=card?.querySelector('h2 .open');
    if (title && (!e.target.closest('button,a,input,select,form') ||
        e.target.closest('.open,.edit-model,.simulate-model,.expand,.show-parts,.open-wiring,.open-pinout')))
      navigation.remember(section,title.pathname,card);
  },true);

  document.addEventListener('deck2000-theme',()=>{
    for (const row of rows) row.view.redraw();
    picker.redraw();
  });

  function notify(message) {
    const toast = $('#toast');
    (detail.hidden ? document.body : detail).append(toast);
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

  function searchText(value) {
    return value.normalize('NFKC').toLowerCase().replace(/(\d)\s*[×x]\s*(?=\d)/g,'$1x').trim();
  }

  function filterRows(rows,format,query,facets,all) {
    const terms = searchText(query.value).split(/\s+/);
    const selected = [...facets.values()].filter(f => f.input.checked);
    const counts = new Map();
    let total = 0, visible = 0;
    for (const {item, el} of rows) {
      const match = item.files[format] && terms.every(term=>item.search.includes(term));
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
    let library = catalogs.parts, rows = [], insert, inspected, scroll = 0, choices;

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
      rows.forEach(choices.prepare);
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
      async open(callback) {
        try {
          await DeckResources.scripts(['lib/component-generators.js','lib/component-configurator.js']);
          choices??=DeckComponentConfigurator.models(catalogs,helperCatalog,
            id=>pageURL(DeckPages.previews[id].image),variant=>{
              const accept=insert;
              close();
              accept(variant.reference,variant.component);
            });
        } catch (error) {
          notify(error.message);
          return;
        }
        if (dialog.open) return;
        insert = callback;
        dialog.showModal();
        show(library);
      },
      add(item) { choices.add(item); },
      active:() => dialog.open,
      redraw() { if (dialog.open) for (const row of rows) row.view.redraw(); },
      close, preview
    };
  }

  const trimColors = {
    '#ff4819':'Orange', '#3ef4e4':'Cyan', '#edf1e8':'Ivory', '#ffbd20':'Yellow',
    '#9864ff':'Violet', '#d2ff17':'Lime', '#ff2951':'Pink', '#53617a':'Slate'
  };

  function addPartsButton(el,bill) {
    const open = add(el.querySelector('.model-actions'),'button',
      'Parts list · '+bill.count+(bill.parts.some(row=>row.decor) ? ' total' : bill.count===1 ? ' part' : ' parts'),
      'btn show-parts');
    open.onclick = () => {
      const link = el.querySelector('h2 .open');
      if (personal) return link.click();
      location.assign(link.href+'#bill-of-materials');
    };
  }

  function addPartsList(info, bill) {
    const rows = new Map();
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
      link.href = entryURL(part);
      link.textContent = (variant ? 'Base · ' : '') + (DeckPages.entries[part]?.name || part);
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
        link.href = entryURL(item.id);
        link.textContent = DeckPages.entries[item.id]?.short || name;
        row.append(amount, link);
        list.append(row);
      }
      const heading = list.previousElementSibling;
      heading.hidden = list.hidden = !count;
      heading.querySelector('span').textContent = count;
    }
    info.append(section);
    let current;
    return (id,scroll=true) => {
      current?.removeAttribute('aria-current');
      current = rows.get(id);
      if (!current) return;
      current.setAttribute('aria-current','true');
      if (scroll) current.scrollIntoView({block:'nearest',inline:'nearest'});
    };
  }

  function add(parent,tag,text,style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    parent.append(node);
    return node;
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
      if (label !== 'Instrument panel') add(container,'strong',label);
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
    const driverButtons = item.withL9110S && group('Motor driver',
      [[false,'DRV8833'],[true,'L9110S']], value => row.selectBuild(row.blank,row.lidar,value));
    const panelButtons = item.blank && group('Instrument panel',[[false,'OLED display'],[true,'Blank plate']],
      blank => row.selectBuild(blank,row.lidar,row.l9110s));
    const lidarButtons = item.lidar && group('LiDAR',
      [['both','Both'],['front','Front'],['rear','Rear'],['none','None']],
      mode => row.selectBuild(row.blank,mode,row.l9110s));
    row.selectBuild = (blank,mode,l9110s,restoring=false) => {
      if (!item.withL9110S) l9110s = false;
      if (!item.blank) blank = false;
      if (!Object.hasOwn(item.lidar || {},mode)) mode = 'both';
      if (row.blank === blank && row.lidar === mode && row.l9110s === l9110s) return;
      const active = expanded===row && workspace;
      active?.close?.();
      if (active && !restoring) rememberCircuit();
      row.blank = blank;
      row.lidar = mode;
      row.l9110s = l9110s;
      driverButtons?.(l9110s);
      panelButtons?.(blank);
      lidarButtons?.(mode);
      const build = item.lidar?.[mode] || item;
      const base = blank ? build.blank : build;
      const selected = l9110s ? item.withL9110S(base) : base;
      row.item = selected === item ? item : {...item,...selected};
      row.simulationLink();
      const facts = el.querySelector('.mesh-facts');
      if (facts) facts.hidden = selected !== item;
      const file = row.item.files.json;
      if (alternateURL) URL.revokeObjectURL(alternateURL);
      alternateURL = selected === item ? null :
        URL.createObjectURL(new Blob([JSON.stringify(file.json,null,2)],{type:'application/json'}));
      json.href = alternateURL || originalURL;
      if (alternateURL) json.download = file.name;
      else json.removeAttribute('download');
      el.querySelector('.size').textContent = row.item.spec;
      el.querySelector('.comment').textContent = row.item.description;
      el.querySelector('.show-parts').remove();
      addPartsButton(el,row.item.bill);
      view.select(file,'json');
      if (active) {
        workspace = openWorkspace(row,active.moving);
        workspace.panel(active.displayed);
      }
    };
    row.blank = false;
    row.lidar = 'both';
    row.l9110s = false;
    driverButtons?.(false);
    panelButtons?.(false);
    lidarButtons?.('both');
  }

  function featuredDiagram(wiring) {
    let choice;
    try { choice = localStorage.getItem('deck2000.wiring.controller'); } catch { /* Optional preference. */ }
    const key = Object.hasOwn(wiring.options,choice) ? choice : wiring.initial;
    return wiring.options[key];
  }

  function diagramBadge(el,title,name,wiring,pinout) {
    const badge = document.createElement('a');
    badge.className = pinout ? 'open-pinout' : 'open-wiring';
    badge.href = pinout ? pageURL(pinout.path) : title.href+'#wiring';
    badge.innerHTML = pinout ?
      '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h1m3 0h1m3 0h1M7 14h1m3 0h1m3 0h1"/></svg>' :
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 2 4 14h7l-1 8 10-12h-7Z"/></svg>';
    add(badge,'strong',pinout ? 'Pinout' : wiring.isolation ? 'Terminal isolation' : wiring.count+' Wiring Diagrams');
    add(badge,'span','→');
    badge.title = (pinout ? 'Explore pinout for ' : 'Browse wiring diagrams for ')+name;
    const panel = el.querySelector('.panel');
    const overlay = add(panel,'img',null,pinout ? 'pinout-hover' : 'wiring-hover');
    overlay.alt = '';
    // Request just the hovered drawing. The canvas stays mounted with
    // the same camera, even when the thumbnail is focused by keyboard.
    function showDrawing() {
      if (pinout) {
        overlay.src = pageURL(pinout.diagram);
        return;
      }
      if (wiring.isolation) {
        overlay.src=pageURL(wiring.isolation);
        badge.title='View isolated terminals';
        return;
      }
      const sample = featuredDiagram(wiring);
      overlay.src = pageURL(sample.image);
      badge.title = 'Preview with '+sample.label+' · Browse all wiring diagrams';
    }
    badge.addEventListener('pointerenter',showDrawing);
    badge.addEventListener('focus',showDrawing);
    el.querySelector('.details').before(badge);
  }

  function createCard(item, index) {
    const el = $('#row').content.firstElementChild.cloneNode(true);
    const title = el.querySelector('h2 .open');
    const page = DeckPages.entries[item.id];
    const name = page?.name || item.name;
    // The grid already has a separate dimensions row.
    title.textContent = page?.short || name;
    if (item.personal) title.href = '?view='+item.id;
    else if (page) {
      item.search = searchText([item.search,name,page.short,page.number,page.aliases,page.massLabel,item.spec].join(' '));
      title.href = pageURL(page.path);
      title.title = 'Open '+name+' details';
    }
    el.querySelector('.size').textContent = item.spec;
    el.querySelector('.specs').hidden = !item.spec;
    if (page?.massLabel) add(el.querySelector('.details'),'span',page.massLabel,'part-mass');
    el.querySelector('.comment').textContent = item.wiring?.summary || item.description || '…';
    const extra = el.querySelector('.extra');
    if (page?.pinout && !article) diagramBadge(el,title,name,null,page.pinout);
    if (item.wiring) {
      if (page?.wiring && !article) diagramBadge(el,title,name,page.wiring);
      add(el.querySelector('.details'),'span',item.wiring.type,'interface-type');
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
    if (item.fitSample) {
      const sample = add(links,'a','Download fit-check STL');
      sample.href = new URL(item.fitSample,root);
      sample.download = '';
    }
    const related = document.createElement('nav');
    related.className = 'references related';
    related.setAttribute('aria-label','Related components');
    for (const [title, href] of item.links || []) {
      const link = document.createElement('a');
      link.textContent = title;
      if (href.startsWith('#')) {
        const params = new URLSearchParams(href.slice(1));
        const other = params.get(catalogs[params.get('view')].param);
        const options = DeckCatalog.modelOptions(params);
        link.href = options ? pageURL(DeckPages.entries[other].viewer)+'#'+options : entryURL(other);
        related.append(link);
      } else {
        link.href = new URL(DeckCatalog.resourcePath(DeckPages.entries,href),root);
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
    const animation = item.assembly && DeckModelPlayback.preset(item.assembly.sourceId);
    if (item.assembly) {
      const tools = $('#assembly-views').content.firstElementChild.cloneNode(true);
      const lid = tools.querySelector('.lid-toggle');
      const {cover} = item.files.json;
      if (cover) lid.textContent = 'Open ' + cover.label;
      else lid.remove();
      if (animation) {
        const play = document.createElement('button');
        play.className = 'btn motion-toggle';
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
    if (!personal) {
      const copy = $('.filters .copy-link').cloneNode(true);
      copy.onclick = copyLink;
      panel.append(copy);
    }
    const view = DeckViewer.create(panel, (file,text) => setupComment(el,file,text), download, animation);
    // Part descriptions are the OBJ's first comment. Read the actual bytes
    // only when the user saves, downloads or manipulates the geometry.
    const obj = item.files.obj;
    if (obj?.editable && obj.preview) {
      const edit = el.querySelector('.edit');
      edit.disabled = false;
      edit.onclick = () => setupComment(el,obj,'# '+obj.comment,true);
    }
    const row = {el, item, view};
    const insert = el.querySelector('.insert-item');
    insert.setAttribute('aria-label','Add ' + name);
    insert.onclick = () => picker.add(item);
    if (item.bill) addPartsButton(el,item.bill);
    if (item.blank || item.withL9110S) instrumentSelector(row);
    if (item.assembly) {
      const edit = el.querySelector('.edit-model');
      const simulate = el.querySelector('.simulate-model');
      row.simulationLink = () => {
        simulate.href = item.personal ? DeckCatalog.simulationLink('?view='+item.id) :
          DeckCatalog.simulationLink(pageURL(page.viewer),row.item.assembly.build);
      };
      row.simulationLink();
      el.querySelector('.model-actions').hidden = false;
      edit.onclick = () => {
        if (item.personal) return location.assign('?edit='+item.id);
        if (page) {
          const target = new URL(page.editor,root);
          if (article) target.hash = location.hash;
          else target.hash = buildParams(row);
          return location.assign(target);
        }
        displayDetail(row,true);
        updateURL();
      };
    }
    const expand = el.querySelector('.expand');
    expand.onclick = () => {
      if (picker.active()) return picker.preview(row);
      if (expanded) return closeDetail();
      if (item.personal) return title.click();
      if (page) {
        const target = new URL(page.viewer,root);
        const state = buildParams(row);
        if (panel.querySelector('.explode-toggle[aria-pressed=true]')) state.set('explode','1');
        if (panel.querySelector('.lid-toggle[aria-pressed=true]')) state.set('lid','1');
        if (format==='stl') state.set('format','stl');
        target.hash = state.toString();
        return location.assign(target);
      }
      displayDetail(row);
      updateURL();
    };
    if (!item.personal) title.onclick = event => {
      if (!picker.active() && page) return;
      event.preventDefault();
      expand.click();
    };
    if (item.section) {
      el.classList.add('helper-card');
      el.dataset.catalog = item.section;
      const label = document.createElement('span');
      label.textContent = 'Close';
      expand.append(label);
    }
    if (page || item.personal) {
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

  // The grid needs neither a session nor the editing and storage tools.
  function loadModel() {
    return DeckResources.scripts(['model-session','model-simulations','model-setup','model-perspectives','navigation','editor-controls','mounts','handles','mount-tools','joint-tools','load-test',
      'lift-tools','layout','layout-tools','edit-history','model-drafts','editor',
      'capabilities','simulation/physical','simulation/rigid','simulation/shapes','simulation/robot-configs','simulation/mechanism',
      'simulation/joint-fields','model-mechanics','model-motion','model-dynamics','model-tests','model-workspace'].map(name=>'lib/'+name+'.js'));
  }

  function returnCircuit() {
    return new URLSearchParams(location.hash.slice(1)).get('from');
  }
  function rememberCircuit(id) {
    const target=new URL(location.href);
    const params=new URLSearchParams(target.hash.slice(1));
    if (id) params.set('from',id);
    else params.delete('from');
    target.hash=params;
    try {history.replaceState(history.state,'',target);} catch {} // Some file origins restrict history.
  }
  function openWorkspace(row,move) {
    return DeckModelWorkspace.open(row,{move,bar,from:returnCircuit(),remember:rememberCircuit,browse:picker.open,download,done:closeDetail,
      partsList:addPartsList,notify});
  }

  // Wait until the requested build has its own mounted workspace.
  function simulateFromLink() {
    if (!workspace || !navigation.consumeSimulation()) return false;
    workspace.simulate();
    return true;
  }

  // Reuse the live canvas and model session. Only component pickers and
  // help need a modal layer. Ordinary page navigation stays interactive.
  const spacer = document.createElement('div');
  let bar,scroll;
  function objectBar(row) {
    const {item}=row;
    const entry=DeckPages.entries[item.id];
    const key=personal?'user_models':section;
    let nav;
    if (personal) {
      nav=navigation.tabs([['Model workspace',location.href,true]]);
    } else if (article) {
      nav=$('.reference .object-nav');
      // Both static entry links lead to this same surface. Keep the
      // current URL and the other destinations (overview, build guide).
      if (item.assembly) {
        nav.querySelector('a:is([href$="-3d.html"],[href$="-editor.html"]):not([aria-current])')?.remove();
        nav.querySelector('[aria-current]').textContent='Model workspace';
      }
    } else {
      nav=navigation.tabs([['Overview',pageURL(entry.path)],
        [item.assembly?'Model workspace':'3D Model',pageURL(entry.viewer),true],
        ...(entry.guide?[['Build Guide',pageURL(entry.guide)]]:[])]);
    }
    if (item.assembly) {
      const current = nav.querySelector('[aria-current]');
      current.onclick = event => {
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
          event.preventDefault();
          if (workspace?.connected) workspace.focusPerspective();
          else row.view.focus();
        }
      };
    }
    const result=navigation.bar({section:key,title:entry?.name||item.name,nav,fullscreen:true,
      id:personal?item.id:new URL(entry.path,root).pathname});
    if (!article && !personal) result.querySelector('.object-back').onclick=e=>{
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      closeDetail();
    };
    return result;
  }
  function displayDetail(row, move = false) {
    if (row?.item.assembly && typeof DeckModelWorkspace==='undefined') {
      // Re-read the current URL in case the user navigated while loading.
      loadModel().then(article ? restoreArticle : restoreNavigation).catch(error=>{
        console.error(error);
        notify('Could not load the model tools. Reload the page to try again.');
      });
      return;
    }
    if (expanded === row) {
      workspace?.linkCircuit(returnCircuit());
      return;
    }
    if (expanded) {
      picker.close();
      const wasMoving = workspace?.moving;
      workspace?.close();
      workspace = null;
      const {el} = expanded;
      expanded.view.restoreAssembly();
      document.body.removeAttribute('data-fullscreen');
      document.body.removeAttribute('data-viewing');
      if (article) $('.reference').prepend(bar.querySelector('.object-nav'));
      bar.remove();
      detail.hidden=true;
      el.classList.remove('expanded');
      spacer.replaceWith(el);
      setExpandButton(el,false);
      window.scrollTo(0,scroll);
      el.querySelector(wasMoving ? '.edit-model' : '.expand').focus({preventScroll:true});
    }
    expanded = row;
    if (!row) return;
    const {el,item,view} = row;
    // Keep even a partly visible card in place when opening from the grid.
    if (!el.classList.contains('click-to-expand')) el.scrollIntoView({block:'nearest'});
    scroll=window.scrollY;
    bar=objectBar(row);
    spacer.style.height = el.offsetHeight + 'px';
    el.replaceWith(spacer);
    el.classList.add('expanded');

    setExpandButton(el,true);
    detail.setAttribute('role','main');
    detail.setAttribute('aria-label',DeckPages.entries[item.id]?.name || item.name);
    detail.append(bar,el);
    detail.hidden=false;
    document.body.setAttribute('data-viewing','');
    el.querySelector('.info').scrollTop = 0;
    if (item.assembly) workspace = openWorkspace(row,move);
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
    button.title = open ? 'Exit expanded view' : 'Expand view';
    if (helper) button.title = 'Close and return to ' + catalogs[el.dataset.catalog].label;
    if (open && article) button.title = 'Return to overview';
    button.setAttribute('aria-label',button.title);
    button.querySelector('path').setAttribute('d',helper ? 'M6 6 18 18M6 18 18 6' : open ?
      'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  }

  function closeDetail() {
    if (workspace?.connected) return workspace.disconnect();
    if (personal) return expanded.item.assembly.persistence.leave();
    if (article) {
      const entry = DeckPages.entries[article.item];
      return location.assign(pageURL(entry.path));
    }
    if (history.state?.expanded) return history.back();
    displayDetail(null);
    updateURL(true);
  }
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || event.defaultPrevented || !expanded || event.repeat ||
        $('dialog[open]') || event.target.matches('input,textarea,select,[contenteditable]')) return;
    event.preventDefault();
    closeDetail();
  });

  // Every library keeps its own search, format and facet selection in its link.
  function gridParams() {
    const params = new URLSearchParams({view:section});
    if (format && format !== library.formats[0]) params.set('format',format);
    for (const [group, facet] of facets) {
      if (facet.input.checked) params.append('type',group);
    }
    if (query.value) params.set('q',query.value);
    return params;
  }

  function buildParams(row,params = new URLSearchParams()) {
    const build=new URLSearchParams(row?.item.assembly?.build);
    for (const key of ['panel','lidar','driver']) {
      if (build.has(key)) params.set(key,build.get(key));
      else params.delete(key);
    }
    return params;
  }

  function restoreBuild(row,params) {
    if (!row?.selectBuild) return;
    const {blank,lidar,l9110s}=DeckCatalog.parseBuild(DeckCatalog.modelOptions(params));
    row.selectBuild(blank,lidar||'both',l9110s,true);
  }

  function updateURL(replace = false) {
    if (article) {
      const target = new URL(location.href);
      target.hash = buildParams(expanded,new URLSearchParams(target.hash.slice(1)));
      history.replaceState(null,'',target);
      return;
    }
    const params = gridParams();
    if (expanded) {
      params.set(library.param,expanded.item.id);
      if (returnCircuit()) params.set('from',returnCircuit());
    }
    buildParams(expanded,params);
    if (workspace?.moving) params.set('edit','1');
    const url = new URL(location.href);
    url.hash = params.size === 1 && defaultSection()===section ? '' : params.toString();
    if (url.href === location.href) return;
    if (replace) history.replaceState(null,'',url);
    else history.pushState({expanded:!!expanded},'',url);
  }

  function showSection(key) {
    if (section === key) return;
    displayDetail(null);
    section = key;
    library = catalogs[key];
    const title = DeckPages.sections[key].heading || library.noun + ' Library';
    DeckHeader.select(key);
    window.scrollTo(0,0);
    $('#page-title').textContent = title;
    const page = DeckPages.sections[key];
    document.title = page.title;
    const url = DeckPages.origin+'/'+page.path;
    $('link[rel=canonical]').href = url;
    $('meta[name=description]').content = page.description;
    for (const [field,value] of Object.entries(page.social)) {
      $('meta[property="'+field+'"],meta[name="'+field+'"]').content = value;
    }
    $('script[type="application/ld+json"]').textContent = JSON.stringify(page.schema);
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

  // The filename determines the object and tool. Only optional controls
  // (assembly variants, exploded view and file format) need saved state.
  function restoreArticle() {
    if (workspace?.connected) return leaveElectronics(restoreArticle);
    const params = new URLSearchParams(location.hash.slice(1));
    section = article.section;
    library = catalogs[section];
    if (!rows.length) {
      const index = library.entries.findIndex(item=>item.id===article.item);
      rows = [createCard(library.entries[index],index)];
      const el = rows[0].el;
      list.append(el);
      const facts = $('.reference .mesh-facts');
      const sample = $('.reference .wiring-feature');
      if (sample) {
        const feature = sample.cloneNode(true);
        const wiring = DeckPages.entries[article.item].wiring;
        function updatePreview() {
          if (wiring.isolation) return;
          const selected = featuredDiagram(wiring);
          feature.querySelector('.wiring-sample').href = pageURL(selected.path);
          feature.querySelector('img').src = pageURL(selected.image);
          feature.querySelector('strong').textContent = selected.label;
        }
        updatePreview();
        window.addEventListener('pageshow',updatePreview);
        window.addEventListener('storage',updatePreview);
        el.querySelector('.details').after(feature);
        el.querySelector('.extra').before(facts.cloneNode(true));
      } else if (facts) el.querySelector('.details').after(facts.cloneNode(true));
    }
    const row = rows[0];
    const format = params.get('format');
    showFiles(rows,library.formats.includes(format) ? format : library.formats[0]);
    restoreBuild(row,params);
    displayDetail(row,article.mode==='edit');
    if (expanded!==row) return; // Finish loading the model tools before applying inspection options.
    if (simulateFromLink()) return;
    const active = workspace;
    active?.ready.then(()=>{
      if (active!==workspace || params.toString()!==new URLSearchParams(location.hash.slice(1)).toString()) return;
      for (const option of ['explode','lid']) {
        if (params.get(option)==='1') row.el.querySelector('.'+option+'-toggle[aria-pressed=false]')?.click();
      }
    });
  }

  // A fragment change can switch the entire build without unloading
  // the document. Resolve edits before letting it replace the canvas.
  function leaveElectronics(restore) {
    const current=workspace;
    current.disconnect().then(left=>{
      if (workspace!==current) return;
      if (left) restore();
      else updateURL(true);
    });
  }
  function restoreNavigation() {
    if (workspace?.connected) return leaveElectronics(restoreNavigation);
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
    showSection(Object.hasOwn(catalogs,key) ? key : defaultSection());
    const groups = new Set(params.getAll('type'));
    for (const [group, facet] of facets) facet.input.checked = groups.has(group);
    query.value = params.get('q') || '';
    const next = params.get('format');
    selectFormat(library.formats.includes(next) ? next : library.formats[0]);
    filter();
    const id = [library.param,...library.aliases].map(key => params.get(key)).find(Boolean);
    const row = rows.find(row => row.item.id === id && !row.el.hidden) || null;
    if (row?.item.section && !expanded) row.el.scrollIntoView({block:'nearest'});
    restoreBuild(row,params);
    displayDetail(row,!!row?.item.assembly && params.get('edit') === '1');
    if (row && expanded===row) simulateFromLink();
    if (replacement) notify(replacement.message);
  }

  async function copyLink() {
    const link = new URL(location.href);
    if (local && !article && !link.hash) link.hash = 'view=' + section;
    try {
      await navigator.clipboard.writeText(link.href);
      notify(local ? (article ? 'Local link copied.' :
        'Local link copied. On another computer, paste it into any library search box.') : 'Link copied.');
    } catch {
      window.prompt('Copy this link',link.href);
    }
  }
  if (personal) {
    return personal({
      catalog:catalogs.models.entries,
      choose:picker.open,
      card(item) {
        const row = createCard(item,rows.length);
        rows.push(row);
        showFiles([row],'json');
        row.open = async move => {
          await loadModel();
          displayDetail(row,move);
          simulateFromLink();
        };
        return row;
      }
    });
  }
  if (article) {
    window.addEventListener('hashchange',restoreArticle);
    restoreArticle();
    return;
  }
  $('.filters .copy-link').onclick = copyLink;

  // A recipient's checkout may be in a different folder. Only use the fragment,
  // never open a pasted file path or navigate to another site.
  query.onpaste = event => {
    const text = event.clipboardData.getData('text/plain').trim();
    if (!/^(?:file:.*\/)?(?:index|deck2000_models|deck2000_parts|construction|electronics)\.html#/i.test(text)) return;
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
  navigation.bindSearch(query);

  function download(file) {
    DeckResources.download(file.name,file.blob);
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

  function setupComment(el, file, text, open=false) {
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
    showEditor(open);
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
        file.blob ??= await DeckCatalog.read(file);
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
  const saved=navigation.returning(section);
  if (saved && !expanded)
    navigation.restore(saved,rows.find(r=>r.el.querySelector('h2 .open').pathname===saved.id)?.el);
  window.addEventListener('hashchange',restoreNavigation);
  window.addEventListener('popstate',() => {
    if (!location.hash) restoreNavigation();
  });
}
