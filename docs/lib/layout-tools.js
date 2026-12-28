'use strict';

function layoutTools({el,ui,view,stage,draft,restoreGuides}) {
  const panel = el.querySelector('.panel');
  const dock = document.querySelector('#layout-tools').content.firstElementChild.cloneNode(true);
  panel.append(dock);
  const tool = key=>dock.querySelector('[data-tool="'+key+'"]');
  const menu = dock.querySelector('.align-menu'), output = dock.querySelector('.measurement');
  const size = ui.querySelector('.selection-size');
  const mm = n=>Number(n.toFixed(2));
  let links, connected, layout;
  const points = [];

  function showMenu(show) {
    menu.hidden = !show;
    tool('align').setAttribute('aria-expanded',String(show));
  }

  function measure(active) {
    points.length = 0;
    panel.classList.toggle('measuring',active);
    tool('measure').setAttribute('aria-pressed',String(active));
    output.hidden = !active;
    output.textContent = 'Pick a surface for point A';
    stage.probe(active ? ruler : null);
  }

  const ruler = {
    command:'measure',
    exit() { measure(false); restoreGuides(); view.focus(); },
    pick(id,point) {
      if (points.length===2) points.length = 0;
      points.push(point);
      if (points.length===1) output.textContent = 'A · '+id+' — Pick point B';
      else {
        const d = point.clone().sub(points[0]);
        const length = document.createElement('strong');
        length.textContent = mm(d.length())+' mm';
        output.replaceChildren(length,'ΔX '+mm(d.x)+'   ΔY '+mm(d.y)+'   ΔZ '+mm(d.z));
      }
      view.redraw();
    },
    draw(ctx,projection,offset,ratio) {
      if (!points.length) return;
      const screen = points.map(point=>{
        const p = point.clone().add(offset).applyMatrix4(projection);
        return [(1+p.x)*ctx.canvas.width/(2*ratio),(1-p.y)*ctx.canvas.height/(2*ratio)];
      });
      ctx.save();
      ctx.scale(ratio,ratio);
      DeckViewer.drawPoints(ctx,...screen);
      ctx.restore();
    }
  };

  function dismiss() {
    showMenu(false);
    if (!output.hidden) measure(false);
  }
  function resumeEditing() {
    showMenu(false);
    if (!output.hidden) { measure(false); restoreGuides(); }
  }
  ui.addEventListener('focusin',resumeEditing);
  ui.addEventListener('pointerdown',resumeEditing);

  function command(action) {
    if (action==='clear' && !menu.hidden) { showMenu(false); return true; }
    const button = tool(action);
    if (button?.disabled) return true;
    if (!button && action!=='all' && action!=='clear') return false;
    view.focus();
    if (action==='measure' && !output.hidden) { ruler.exit(); return true; }
    const opening = menu.hidden;
    dismiss();
    if (action==='measure') measure(true);
    else if (action==='align') showMenu(opening);
    else {
      if (action==='all') {
        const anchor = draft.selected?.id;
        const ids = draft.data.instances.map(i=>i.id).filter(id=>id!==anchor);
        if (anchor) ids.push(anchor);
        draft.selectMany(ids);
      }
      if (action==='clear') draft.selectMany([]);
      if (action==='connected') draft.selectMany([...connected].filter(id=>!draft.selection.includes(id)).concat(draft.selection));
      if (action==='drop') draft.drop(layout);
    }
    return true;
  }
  for (const button of dock.querySelectorAll('[data-tool]')) button.onclick = ()=>command(button.dataset.tool);

  for (const axis of ['x','y','z']) {
    const label = document.createElement('b');
    label.textContent = axis.toUpperCase();
    const grid = menu.querySelector('.align-axes');
    grid.append(label);
    for (const side of ['min','center','max']) {
      const button = document.createElement('button');
      button.textContent = side==='center' ? 'Center' : side==='min' ? 'Min' : 'Max';
      button.setAttribute('aria-label','Align '+label.textContent+' '+side);
      button.onclick = ()=>{
        draft.align(layout,axis,side);
        view.focus();
      };
      grid.append(button);
    }
  }

  function update(connections) {
    dismiss();
    links = connections;
    layout = null;
    connected = DeckMechanics.connected(draft.selection,links);
    tool('connected').disabled = connected.size===draft.selection.length;
    tool('align').disabled = tool('drop').disabled = true;
    size.hidden = !draft.selected;
  }

  function ready() {
    if (!draft.selected) return;
    size.hidden = false;
    layout = stage.bounds(draft.selection,links);
    const dimensions = layout.total.getSize(new THREE.Vector3()).toArray().map(mm);
    size.textContent = 'XYZ  '+dimensions.join(' × ')+' mm';
    tool('drop').disabled = Math.abs(layout.total.min.z)<1e-7;
    tool('align').disabled = layout.groups.length<2;
    menu.querySelector('strong').textContent = 'Align to '+layout.anchor;
  }
  return {command,update,ready,remove() {
    ui.removeEventListener('focusin',resumeEditing);
    ui.removeEventListener('pointerdown',resumeEditing);
    dock.remove();
    panel.classList.remove('measuring');
  }};
}
