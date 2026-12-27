'use strict';

function jointTools(find,button,stage,draft,refresh,library) {
  const box = find('.joint-box'), bore = find('.bore'), mate = find('.mate');
  const action = button('fasten'), status = find('.save-state');
  const key = DeckMechanics.portKey;
  let analysis, ports, choices, options, selected;
  let pendingPair;
  button('joints').hidden = !library;

  function resolve() {
    if (!library) return {pieces:[],issues:[]};
    analysis = DeckMechanics.resolve(draft.data,library);
    const count = draft.data.mechanics?.joints.length || 0;
    const invalid = !!analysis.issues.length;
    button('joints').querySelector('span').textContent = count + (count===1?' joint':' joints');
    button('joints').classList.toggle('invalid',invalid);
    button('download').disabled = invalid;
    if (invalid) status.textContent = 'Fix or remove misaligned fasteners before export.';
    const current = draft.selected;
    if (draft.selection.length !== 1) {
      selected = null;
      pendingPair = null;
      return analysis;
    }
    ports = analysis.ports.filter(p => p.ref.instance === current.id);
    choices = DeckMechanics.candidates(analysis,current.id,library);
    const aligned = DeckMechanics.aligned(choices);
    const batch = button('fasten-all');
    batch.hidden = aligned.length < 2;
    const layout = choices.some(c => c.layoutOnly && aligned.includes(c.joint));
    batch.textContent = (layout ? 'Preview ' : 'Install ') + aligned.length + ' aligned fasteners';
    batch.onclick = () => { draft.fasten(aligned); refresh(); };
    const nearest = choices.find(c => pendingPair && c.through.label === pendingPair.through.label &&
      c.seat.label === pendingPair.seat.label) || choices[0];
    const keep = selected === current && bore.value;
    selected = current;
    bore.replaceChildren(...ports.map(p => new Option(p.ref.port + (analysis.used.has(p.label)?' · in use':''),p.label)));
    bore.disabled = !ports.length;
    if (!ports.length) bore.add(new Option('No declared bores'));
    else if (keep) bore.value = keep;
    else if (nearest) bore.value = local(nearest).label;

    const list = find('.joint-list');
    list.replaceChildren();
    for (const joint of draft.data.mechanics?.joints || []) {
      const row = document.createElement('div');
      const info = document.createElement('button');
      const remove = document.createElement('button');
      info.textContent = joint.id + ' · ' + key(joint.through) + ' → ' + key(joint.seat);
      const connection = analysis.connections.find(c => c.id === joint.id);
      if (connection?.layoutOnly) info.textContent += ' · Layout only';
      if (!connection) {
        info.textContent += ' · Invalid';
        info.className = 'invalid';
      }
      info.onclick = () => { draft.select(joint.through.instance); refresh(); };
      remove.className = 'btn';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label','Remove ' + joint.id);
      remove.onclick = () => { draft.unfasten(joint.id); refresh(); };
      row.append(info,remove);
      list.append(row);
    }
    updateOptions();
    if (pendingPair && nearest) mate.selectedIndex = options.indexOf(nearest);
    pendingPair = null;
    return analysis;
  }

  function local(c) { return c.through.ref.instance === selected.id ? c.through : c.seat; }
  function other(c) { return local(c) === c.through ? c.seat : c.through; }
  function updateOptions() {
    const port = ports[bore.selectedIndex];
    options = choices.filter(c => local(c) === port);
    mate.replaceChildren(...options.map(c => new Option(other(c).label + ' · ' + Number(c.distance.toFixed(3)) + ' mm')));
    mate.disabled = !options.length;
    if (!options.length) mate.add(new Option('No available match'));
  }
  function preview() {
    const port = ports[bore.selectedIndex], choice = options[mate.selectedIndex];
    const aligned = choice && choice.distance <= .001;
    action.disabled = !choice;
    action.textContent = choice && !aligned ? 'Align selected component' : 'Install screw and insert';
    let description = 'Only measured and declared bores are eligible.';
    const installed = port && analysis.connections.find(j =>
      key(j.through) === port.label || key(j.seat) === port.label);
    if (port) {
      const p = port.profile;
      const state = installed?.layoutOnly ? 'Layout only' : installed ? 'Insert installed' : 'Unthreaded seat';
      description = (p.kind === 'insertSeat' ? state : 'Clearance') +
        ' · Ø' + p.diameter + ' × ' + p.depth + ' mm';
      if (analysis.used.has(port.label)) description += ' · In use';
      const xyz = v => v.toArray().map(n => Number(n.toFixed(3))).join(', ');
      description += '\nXYZ [' + xyz(port.position) + '] mm\nInward [' + xyz(port.axis) + ']';
    }
    find('.bore-info').textContent = description;
    const info = find('.pair-info');
    if (installed) {
      action.textContent = (installed.layoutOnly ? 'Preview · ' : 'Installed · ') + installed.id;
      info.textContent = installed.screw + ' + ' + installed.insert + ' · ' + installed.engagement + ' mm nominal engagement';
    } else if (!choice) info.textContent = 'Choose a free bore and face both axes in the insertion direction.';
    else {
      const screw = library.hardware[choice.joint.screw], insert = library.hardware[choice.joint.insert];
      const thread = library.threads[screw.thread];
      const reach = screw.length-choice.through.profile.depth;
      info.textContent = 'M' + thread.diameter + ' × ' + thread.pitch + ' · ' + screw.length +
        ' mm screw · ' + insert.length + ' mm insert · ' + Math.min(insert.length,reach) + ' mm nominal engagement';
    }
    if (installed?.layoutOnly || choice?.layoutOnly) {
      if (aligned && !installed) action.textContent = 'Preview screw and insert';
      info.textContent += '\nLayout only. The insert needs a larger seat. See Checks after placement.';
    }
    const start = port && (port.profile.kind === 'clearance' ? port.exit : port.position);
    const end = choice && (other(choice) === choice.through ? choice.through.exit : choice.seat.position);
    stage.guide(ports,start,end,null,i => { bore.selectedIndex = i; updateOptions(); preview(); });
  }
  bore.onchange = () => { updateOptions(); preview(); };
  mate.onchange = preview;
  action.onclick = () => {
    const c = options[mate.selectedIndex];
    if (c.distance <= .001) draft.fasten(c.joint);
    else {
      pendingPair = c;
      draft.move(selected.position.map((n,i) => Number((n+c.delta.getComponent(i)).toFixed(8))));
    }
    refresh();
  };
  return {box,resolve,preview,library};
}
