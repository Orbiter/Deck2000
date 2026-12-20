'use strict';

function mountLibrary(catalogs) {
  const $ = selector => document.querySelector(selector);
  const list = $('#list'), query = $('#query'), types = $('#types');
  const detail = $('#detail');
  const picker = createPicker();
  const facets = new Map();
  const defaultSection = Object.keys(catalogs)[0];
  let section, library, format, expanded, stopEditing, toastTimer;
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
    for (const [group, caption] of labels) {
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
    const box = $('#format');
    box.replaceChildren();
    for (const key of library.formats) {
      const option = $('#format-option').content.firstElementChild.cloneNode(true);
      const input = option.querySelector('input');
      input.value = key;
      input.disabled = library.formats.length === 1;
      option.append(key.toUpperCase());
      box.append(option);
    }
    $('.format').hidden = !library.formats.length;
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
        counts.set(item.group, (counts.get(item.group) || 0) + 1);
      }
      el.hidden = !match || (selected.length > 0 && !facets.get(item.group).input.checked);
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
    $('#count').textContent = visible + ' ' + (visible === 1 ? library.param : library.key);
    $('#empty').hidden = visible > 0;
    $('#empty p').textContent = library.entries.length ?
      'No matching ' + library.key + ' found.' : 'No ' + library.key + ' available.';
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
      el.querySelector('.note').hidden = !file?.editable && !item.description;
      el.querySelector('.edit').hidden = !file?.editable || !el.querySelector('form').hidden;
      view.select(file,format);
    }
  }

  // The editor occupies the Models grid, so its picker can borrow the
  // inactive Parts and Helpers cards without creating a second set of views.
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

  function addPartsList(el, bill) {
    const info = el.querySelector('.info');
    const section = $('#parts-list').content.firstElementChild.cloneNode(true);
    const parts = section.querySelector('.print-parts');
    const helpers = section.querySelector('.helper-parts');
    const total = bill.count + (bill.count === 1 ? ' part' : ' parts');
    parts.previousElementSibling.querySelector('span').textContent =
      total + (bill.modified ? ' · ' + bill.modified + ' modified' : '');
    for (const {part, variant, quantity, file} of bill.parts) {
      const row = $('#print-part').content.firstElementChild.cloneNode(true);
      row.querySelector('.quantity').textContent = quantity + '×';
      const link = row.querySelector('a');
      link.href = '#view=parts&format=stl&part=' + part;
      link.textContent = variant ? 'Base · ' + part : part;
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
      parts.append(row);
    }
    const heading = helpers.previousElementSibling;
    heading.hidden = helpers.hidden = !bill.helperCount;
    heading.querySelector('span').textContent = bill.helperCount;
    for (const {id, name, quantity} of bill.helpers) {
      const row = document.createElement('li');
      const amount = document.createElement('span');
      amount.className = 'quantity';
      amount.textContent = quantity + '×';
      const link = document.createElement('a');
      link.href = '#view=helpers&helper=' + id;
      link.textContent = name;
      row.append(amount, link);
      helpers.append(row);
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
  }

  function createCard(item, index) {
    const el = $('#row').content.firstElementChild.cloneNode(true);
    el.querySelector('h2 button').textContent = item.name;
    el.querySelector('.size').textContent = item.spec;
    el.querySelector('.specs').hidden = !item.spec;
    el.querySelector('.comment').textContent = item.description || '…';
    const extra = el.querySelector('.extra');
    for (const text of item.details || []) {
      const p = document.createElement('p');
      p.textContent = text;
      extra.append(p);
    }
    const links = el.querySelector('.references');
    for (const [title, href] of item.links || []) {
      const link = document.createElement('a');
      link.textContent = title;
      link.href = href;
      if (!href.startsWith('#')) {
        link.target = '_blank';
        link.rel = 'noopener';
      }
      links.append(link);
    }
    const panel = el.querySelector('.panel');
    panel.querySelector('.index').textContent = String(index+1).padStart(2,'0');
    const copy = $('.filters .copy-link').cloneNode(true);
    copy.onclick = copyLink;
    panel.append(copy);
    const view = DeckViewer.create(panel, (file,text) => setupComment(el,file,text), download);
    const row = {el, item, view};
    const add = el.querySelector('.insert-item');
    add.setAttribute('aria-label','Add ' + item.name);
    add.onclick = () => picker.add(item);
    if (item.bill) addPartsList(el, item.bill);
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
      displayDetail(row);
      updateURL();
    };
    el.querySelector('h2 button').onclick = () => expand.click();
    return row;
  }

  // Move the same card into the modal so its camera, drafts and loaded meshes
  // survive both directions. Keep a spacer in the grid to preserve scroll position.
  const spacer = document.createElement('div');
  function displayDetail(row, editing = false) {
    if (expanded === row && !!stopEditing === editing) return;
    if (expanded) {
      picker.close();
      const wasEditing = !!stopEditing;
      stopEditing?.();
      stopEditing = null;
      const {el} = expanded;
      detail.close();
      el.classList.remove('expanded');
      spacer.replaceWith(el);
      setExpandButton(el,false);
      el.querySelector(wasEditing ? '.edit-model' : '.expand').focus({preventScroll:true});
    }
    expanded = row;
    if (!row) return;
    const {el,item,view} = row;
    el.scrollIntoView({block:'nearest'});
    spacer.style.height = el.offsetHeight + 'px';
    el.replaceWith(spacer);
    el.classList.add('expanded');
    setExpandButton(el,true);
    detail.setAttribute('aria-label',item.name);
    detail.append(el);
    detail.showModal();
    el.querySelector('.info').scrollTop = 0;
    if (editing) {
      stopEditing = DeckEditor.open(row,picker.open,download,closeDetail);
    }
    view.focus();
    view.redraw();
  }

  function setExpandButton(el, open) {
    const button = el.querySelector('.expand');
    button.title = open ? 'Exit expanded view' : 'Expand view';
    el.querySelector('h2 button').title = button.title;
    button.setAttribute('aria-label',button.title);
    button.querySelector('path').setAttribute('d',open ?
      'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  }

  function closeDetail() {
    if (history.state?.expanded) return history.back();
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
    $('#models-intro').hidden = key !== 'models';
    query.placeholder = 'Search ' + library.key + '…';
    query.setAttribute('aria-label','Search ' + library.key);
    $('.facets').setAttribute('aria-label',library.noun + ' filters');
    for (const label of document.querySelectorAll('.type-label')) label.textContent = library.noun + ' types';
    list.setAttribute('aria-label',library.noun + 's');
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
    const key = params.get('view');
    showSection(Object.hasOwn(catalogs,key) ? key : defaultSection);
    if (library.helperAliases) {
      const canonical = new URLSearchParams();
      const helper = params.get('helper');
      const id = library.helperAliases.get(helper) || helper;
      const entry = id && library.entries.find(item => item.id === id);
      // Older detail links can still filter by the helper's original prefix.
      const oldGroup = entry && !params.getAll('type').includes(entry.group) && id.split('_')[0];
      for (const [name,value] of params) {
        const alias = ['type','helper','q'].includes(name) && library.helperAliases.get(value);
        const key = alias || value;
        canonical.append(name,name === 'type' && key === oldGroup ? entry.group : key);
      }
      if (canonical.toString() !== params.toString()) {
        history.replaceState(history.state,'','#' + canonical);
        params = canonical;
      }
    }
    const groups = new Set(params.getAll('type'));
    for (const [group, facet] of facets) facet.input.checked = groups.has(group);
    query.value = params.get('q') || '';
    const next = params.get('format');
    selectFormat(library.formats.includes(next) ? next : library.formats[0]);
    filter();
    gridParams();
    const id = [library.param,...library.aliases].map(key => params.get(key)).find(Boolean);
    const row = rows.find(row => row.item.id === id && !row.el.hidden) || null;
    displayDetail(row,!!row?.item.assembly && params.get('edit') === '1');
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
