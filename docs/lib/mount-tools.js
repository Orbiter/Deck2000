'use strict';

function mountTools(find,button,stage,draft,refresh,fasteners,references) {
  const box = find('.mount-box'), checks = find('.check-box');
  const source = find('.mount-source'), target = find('.mount-target');
  const magnet = find('.magnet');
  const checkButton = button('checks'), mountButton = button('mounts');
  let analysis, options, selected;

  function preview() {
    if (!fasteners.box.hidden) return fasteners.preview();
    const point = analysis.points[source.selectedIndex];
    const match = options[target.selectedIndex];
    const aligned = match && match.distance < .001;
    button('snap').disabled = !match || aligned;
    const note = find('.mount-note');
    if (!point) note.textContent = 'No mounting points defined for this object. Use manual placement.';
    else if (['pcb','fanReference','motorReference','mountReference','opticalReference'].includes(point.kind)) note.textContent =
      (point.kind === 'pcb' ? 'PCB underside · XYZ ' : 'XYZ ') +
      point.position.toArray().map(n => Number(n.toFixed(3))).join(', ') + ' mm · Manual placement';
    else if (!match) note.textContent = 'No free mating surface faces this point. Try another point or rotate the part.';
    else if (aligned) note.textContent = 'Aligned · ' + match.position.join(', ') + ' mm';
    else note.textContent = 'Move ' + Number(match.distance.toFixed(3)) + ' mm to XYZ ' + match.position.join(', ') + '.';
    if (box.hidden || !point) return stage.guide([]);
    stage.guide(analysis.points,point.position,match?.target.position,null,index => {
      source.selectedIndex = index;
      targets();
    });
  }
  function targets() {
    const point = analysis.points[source.selectedIndex];
    options = analysis.matches.filter(m => m.source === point);
    target.replaceChildren(...options.map(({target,distance}) =>
      new Option(target.body.item.id + ' · ' + target.label + ' · ' + Number(distance.toFixed(2)) + ' mm')));
    target.disabled = !options.length;
    if (!options.length) target.add(new Option('No match'));
    preview();
  }
  function show(panel) {
    box.hidden = panel !== box;
    checks.hidden = panel !== checks;
    fasteners.box.hidden = panel !== fasteners.box;
    button('joints').setAttribute('aria-expanded',!fasteners.box.hidden);
    mountButton.setAttribute('aria-expanded',!box.hidden);
    checkButton.setAttribute('aria-expanded',!checks.hidden);
    preview();
  }
  mountButton.onclick = () => show(box.hidden ? box : null);
  checkButton.onclick = () => show(checks.hidden ? checks : null);
  button('joints').onclick = () => show(fasteners.box.hidden ? fasteners.box : null);
  source.onchange = targets;
  target.onchange = preview;
  button('snap').onclick = () => {
    draft.move(options[target.selectedIndex].position);
    refresh();
  };

  function update(resolved) {
    const item = draft.selected;
    if ((!item && !box.hidden) || (draft.selection.length !== 1 && !fasteners.box.hidden)) {
      box.hidden = fasteners.box.hidden = true;
      mountButton.setAttribute('aria-expanded',false);
      button('joints').setAttribute('aria-expanded',false);
    }
    analysis = DeckMounts.analyze(draft.data.instances,item?.id,fasteners.library,references,resolved.connections);
    analysis.matches = analysis.matches.filter(m => !draft.selection.includes(m.target.body.item.id));
    const {points,matches,issues} = analysis;
    issues.unshift(...resolved.issues,...(resolved.warnings || []));
    const keep = selected === item && source.selectedIndex >= 0;
    const index = keep ? source.selectedIndex : points.indexOf(matches[0]?.source);
    selected = item;
    source.replaceChildren(...points.map(p => new Option(p.label)));
    source.disabled = !points.length;
    if (!points.length) source.add(new Option('Manual placement'));
    source.selectedIndex = Math.max(0,index);
    targets();
    mountButton.title = points.length + ' mounting points';
    checkButton.querySelector('span').textContent = issues.length;
    checkButton.classList.toggle('has-issues',issues.length>0);
    const list = find('.issues');
    list.replaceChildren();
    if (!issues.length) list.textContent = 'No issues detected by the available rules.';
    for (const {id,message} of issues) {
      const row = document.createElement('button');
      const name = document.createElement('strong');
      name.textContent = id;
      row.append(name,message);
      row.setAttribute('aria-current',draft.selection.includes(id));
      row.onclick = () => { draft.select(id); refresh(); };
      list.append(row);
    }
  }

  function drag(value,axis,bypass) {
    const match = magnet.checked && !bypass && DeckMounts.snap(analysis.matches,draft.selected.position,axis,axis == null ? value : value[axis]);
    if (!match) {
      stage.guide([]);
      return value;
    }
    const p = match.target;
    stage.guide([],null,p.position,'Snap · ' + p.body.item.id + ' · ' + p.label);
    return match.position;
  }
  return {update,drag,preview};
}
