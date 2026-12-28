'use strict';

// Test poses live only in the viewer. Neither a drag nor a change of load
// writes a placement, an undo entry, or a hardware property to the draft.
function liftTools({el,ui,view,find,button,stage,draft,refresh,notify,onDynamics}) {
  const panel = find('.lift-panel'), launch = button('test');
  const slider = find('.test-height input'), inputs = [...find('.load-fields').querySelectorAll('input')];
  const note = find('.test-note'), results = find('.test-results');
  const number = n => Number(n.toPrecision(4)).toString();
  const vector = xyz => new THREE.Vector3(...xyz);
  const colors = {a:'#00877f',b:'#ffc12e',connected:'#47beb1',idle:'#8491a2'};
  const overloaded = new Set();
  let analysis, pull, hold, loading, picking, ids, height, transforms;
  const simulation=DeckModelTests({find,button,draft,stage});
  let dynamic=false,reopen=false,revision=draft.physicalRevision,selecting=false;

  function dynamics(on) {
    dynamic=on;
    stage.testState({visible:on});
    launch.querySelector('span').textContent=on?'Hide tests':'Exit test';
    el.classList.toggle('dynamic-test',on);
    button('dynamics').setAttribute('aria-pressed',String(on));
    find('.static-tests').hidden=on;
    find('.dynamics-panel').hidden=!on;
    onDynamics?.(on);
  }

  function setPicking(which) {
    picking = which;
    for (const key of ['pull','hold']) button(key).setAttribute('aria-pressed',String(key===which));
    if (loading) find('.test-help').textContent = which==='hold' ?
      'Click another part to clamp it at B. Choose A to move the lift point.' :
      'Click a surface to pull at A. Shift-click another part to clamp it at B.';
  }

  function mode(load) {
    if (dynamic) {
      simulation.invalidate();
      dynamics(false);
      stage.probe(tool);
      pull=selectedPoint();
      hold=null;
      slider.value=0;
    }
    loading = load;
    button('lift').setAttribute('aria-pressed',String(!load));
    button('load').setAttribute('aria-pressed',String(load));
    button('hold').hidden = !load;
    find('.load-fields').hidden = !load;
    find('.test-height').hidden = load;
    find('.test-members').hidden = load;
    if (!load) find('.test-help').textContent =
      'Drag any part upward. Only installed fasteners carry other parts along. Use ↑ or ↓ for 1 mm steps.';
    find('.test-disclaimer').textContent = load ?
      'Joint comparison only. Rigid parts, no gravity, contact or material failure. This is not a load rating.' :
      'Preview only. Your draft stays unchanged.';
    setPicking(load && pull && ids.size>1 && !hold ? 'hold' : 'pull');
    update();
  }

  function selectedPoint() {
    const active = draft.selected;
    return active ? {id:active.id,point:vector(active.position)} : null;
  }
  function reset() {
    if (dynamic) return simulation.configure();
    pull = selectedPoint();
    hold = null;
    slider.value = 0;
    for (const input of inputs) input.value = input.defaultValue;
    mode(false);
  }

  function enter(motion=false) {
    analysis = draft.resolved.analysis;
    el.classList.add('testing');
    panel.hidden = false;
    launch.setAttribute('aria-pressed','true');
    launch.querySelector('span').textContent = 'Exit test';
    launch.title = 'Return to editing (Esc)';
    ui.scrollTop = 0;
    if (motion || reopen) {
      showDynamics();
    } else {
      dynamics(false);
      stage.probe(tool);
      reset();
    }
    view.focus();
  }

  function hide() {
    if (panel.hidden) return;
    reopen=dynamic;
    dynamics(false);
    stage.probe(null);
    panel.hidden = true;
    el.classList.remove('testing');
    launch.setAttribute('aria-pressed','false');
    launch.querySelector('span').textContent = 'Mechanical tests';
    launch.title = 'Lift, compare fastener loads or simulate motion';
  }

  function exit() {
    if (draft.reviewing) return simulation.back();
    hide();
    refresh();
    view.focus();
  }

  function sync(event) {
    if (event==='review' || event==='return') {
      el.classList.toggle('reviewing',draft.reviewing);
      launch.querySelector('span').textContent=draft.reviewing?'Return to model':'Hide tests';
      launch.title=draft.reviewing?'Leave read-only replay':'Return to editing (Esc)';
      return;
    }
    if (revision!==draft.physicalRevision) {
      revision=draft.physicalRevision;
      if (simulation.changed()) notify('Model changed. Open Mechanical tests to check the settings and run again.');
      hide();
      return;
    }
    if (panel.hidden) return;
    if (event!=='selection' || selecting) return;
    if (dynamic) return simulation.selection();
    const active=selectedPoint();
    if (active && loading && picking==='hold') {
      hold=active;
      setPicking('pull');
    } else {
      pull=active;
      if (!pull || !ids.has(pull.id)) slider.value=0;
      if (loading && !hold && pull) setPicking('hold');
    }
    update();
  }

  function mapPoint(id,point,inverse=false) {
    const move = transforms.get(id);
    const p = point.clone();
    if (!move) return p;
    const {center,rotation,shift} = move;
    p.sub(center);
    if (inverse) p.sub(shift).applyQuaternion(rotation.clone().invert());
    else p.applyQuaternion(rotation).add(shift);
    return p.add(center);
  }

  function paint() {
    stage.pose((item,group)=>{
      const {owner} = draft.resolved.describe(item.id);
      if (!ids.has(owner)) return loading && hold?.id===owner ? colors.b : colors.idle;
      const move = transforms.get(owner);
      if (move) {
        group.position.copy(mapPoint(owner,group.position));
        group.quaternion.premultiply(move.rotation);
      }
      if (item.owner && overloaded.has(item.id.split('/')[0])) return '#e73636';
      if (!loading) group.position.z += height;
      return owner===pull.id ? colors.a : loading && owner===hold?.id ? colors.b : colors.connected;
    });
  }

  function lift(value) {
    slider.value = String(Math.round(value));
    height = Number(slider.value);
    find('.test-height output').textContent = height+' mm';
    paint();
  }

  function line(text,warning=false) {
    const row = document.createElement('div');
    if (warning) row.className = 'test-warning';
    row.textContent = text;
    results.append(row);
  }

  function loadTest() {
    if (!pull) return 'Choose a lift point on a part.';
    if (!hold) return ids.size > 1 ? 'Pick a second teal part as the fixed support.' :
      'A lifts alone. Install fasteners to transmit a load to another part.';
    const values = {};
    for (const input of inputs) {
      const optional = input.hasAttribute('min');
      if (optional && !input.value && !input.validity.badInput) continue;
      const n = input.valueAsNumber;
      if (!Number.isFinite(n) || Math.abs(n)>1e12 || (optional && n<=0))
        return 'Enter a finite load and positive stiffness or limits, or clear optional fields.';
      values[input.name] = n;
    }
    const test = DeckLoadTest.analyze(draft.data.instances,analysis.connections,pull,hold,values);
    if (test.error) return test.error;
    line('Span '+number(test.span)+' mm · Moment at B '+number(test.moment.length())+' N·mm');
    if (test.relative && values.rotational) line('Enter linear stiffness to use rotational stiffness.',true);
    if (test.free) {
      line('Free motion · no static equilibrium',true);
    } else {
      if (test.nullity) line('Free axes remain. Travel is indeterminate.',true);
      if (test.travel != null) {
        line('Z travel '+number(test.travel)+' mm · Twist '+number(test.angle)+'°');
        if ([...test.motion.values()].some(m=>m.spin.length()>.1))
          line('Large rotation. Outside the small-motion range.',true);
      }
      const limits = test.rows.some(r=>r.ratio!=null);
      if (!limits) line('Strength limits unknown.');
      const ordered = test.rows.sort((a,b)=>(b.ratio??-1)-(a.ratio??-1));
      for (const row of ordered) {
        const usage = row.ratio==null ? '' : ' · '+number(100*row.ratio)+'% of '+row.governing+' limit';
        if (row.ratio>=1) overloaded.add(row.id);
        const torque = row.twist ? ' · '+number(row.twist)+' N·mm' : '';
        line(row.id+' · '+number(row.tension)+' N pull · '+number(row.shear)+' N shear'+torque+usage,row.ratio>=1);
      }
      if (limits) line('Highest available pull or shear ratio per joint. Torque and combined failure are excluded.');
    }
    // Normalize only the drawing. Keep the unscaled values in the report.
    const max = Math.max(0,...[...test.motion.values()].map(m=>Math.max(m.shift.length()/6,m.spin.length()/.12)));
    if (max && (!test.nullity || test.free)) {
      for (const [id,m] of test.motion) {
        const rotation = new THREE.Group().quaternion.setFromAxisAngle(m.spin.clone().normalize(),m.spin.length()/max);
        transforms.set(id,{center:m.center,rotation,shift:m.shift.clone().divideScalar(max)});
      }
      line(test.free ? 'Illustrative free direction only.' : 'Movement scaled for visibility.');
    }
    if (test.free) return 'The joints cannot resist this load in the current spring model. Check the fastening pattern.';
    return test.relative ? 'Equal point springs · relative comparison. Add stiffness for travel.' :
      'Linear joint springs · estimated response under the applied load.';
  }

  function update() {
    transforms = new Map();
    overloaded.clear();
    const instances = draft.data.instances;
    ids = pull ? DeckLoadTest.connected(pull.id,analysis.connections) : new Set();
    const joints = analysis.connections.filter(j=>ids.has(j.through.instance));
    for (const [key,mark] of [['pull',pull],['hold',hold]]) {
      const point = button(key);
      point.querySelector('span').textContent = mark ? mark.id : key==='pull' ? 'Pick lift point' : 'Pick support';
      point.title = mark ? 'XYZ ['+mark.point.toArray().map(n=>Number(n.toFixed(2))).join(', ')+'] mm' : '';
    }
    find('.test-counts').textContent = ids.size+' of '+instances.length+(loading?' connected':' lifted')+
      ' · '+joints.length+(joints.length===1?' joint':' joints');
    find('.test-members div').textContent = [...ids].join(' · ');
    results.replaceChildren();
    if (analysis.issues.length) line(analysis.issues.length+' invalid fastener(s) excluded. See Checks.',true);
    if (joints.some(j => j.layoutOnly)) line('Layout only. Insert seats require modification before assembly.',true);
    note.textContent = loading ? loadTest() : !pull ? 'Pick a part to start.' :
      joints.length ? 'Teal parts lift together. Gray parts stay in place.' :
      'This part lifts alone. Snapped positions and loose hardware do not fasten parts.';
    if (overloaded.size) note.textContent += ' Red rings mark joints at or above a limit.';
    if (loading) paint();
    else lift(Number(slider.value));
    const edit = button('edit-bolts');
    edit.hidden = !pull || !analysis.ports?.some(p=>p.ref.instance===pull.id);
    if (!edit.hidden) edit.textContent = 'Fasteners · '+pull.id;
    else if (pull && !loading) note.textContent += ' This part has no declared bores.';
  }

  function pick(id,point,shift) {
    if (ids.has(id) && !loading) point.z -= height;
    const picked = {id,point:mapPoint(id,point,true)};
    if (loading && (shift || picking==='hold')) {
      hold = picked;
      setPicking('pull');
    } else {
      if (pull && !ids.has(id)) slider.value = 0;
      pull = picked;
      if (loading) setPicking(!hold && analysis.connections.some(j=>
        j.through.instance===id || j.seat.instance===id) ? 'hold' : 'pull');
    }
    // The test marks are points on the selected bodies. Keep the actual
    // surface hit when the selection event returns from the workspace.
    selecting=true;
    try { draft.select(id); } finally { selecting=false; }
    update();
    if (loading) return;
    const start = height;
    return delta => lift(start+delta);
  }

  function draw(ctx,projection,offset,ratio) {
    if (!pull) return;
    const project = mark=>{
      const p = mapPoint(mark.id,mark.point);
      if (!loading) p.z += height;
      p.add(offset).applyMatrix4(projection);
      return [(1+p.x)*ctx.canvas.width/(2*ratio),(1-p.y)*ctx.canvas.height/(2*ratio)];
    };
    const a = project(pull), b = loading && hold && project(hold);
    ctx.save();
    ctx.scale(ratio,ratio);
    for (const joint of analysis.connections) {
      if (!overloaded.has(joint.id)) continue;
      const [x,y] = project({id:joint.seat.instance,point:vector(joint.origin)});
      ctx.beginPath(); ctx.arc(x,y,7,0,Math.PI*2);
      ctx.strokeStyle = 'white'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#d52e33'; ctx.lineWidth = 3; ctx.stroke();
    }
    DeckViewer.drawPoints(ctx,a,b);
    ctx.restore();
  }

  const tool = {draw,pick,exit,paint,nudge:step=>{if (!loading) lift(height+step);}};
  button('lift').onclick = () => mode(false);
  button('load').onclick = () => mode(true);
  function showDynamics() {
    if (dynamic) return;
    stage.probe(null);
    dynamics(true);
    for (const id of ['lift','load']) button(id).setAttribute('aria-pressed','false');
    find('.test-disclaimer').textContent='Ideal rigid links and shafts. Fixed roots share one base. No motor friction, floor, collision or strength model.';
    refresh();
    simulation.open();
  }
  button('dynamics').onclick=showDynamics;
  button('pull').onclick = () => { setPicking('pull'); view.focus(); };
  button('hold').onclick = () => { setPicking('hold'); view.focus(); };
  button('test-reset').onclick = () => { reset(); view.focus(); };
  button('edit-bolts').onclick = () => {
    exit();
    draft.select(pull.id);
    if (find('.joint-box').hidden) button('joints').click();
    find('.joint-box').scrollIntoView({block:'nearest'});
  };
  slider.oninput = () => lift(Number(slider.value));
  for (const input of inputs) input.oninput = update;
  return {sync,enter,exit,mounted:simulation.mounted,preview:simulation.preview,
    close() {
      hide();
      simulation.close();
      el.classList.remove('reviewing');
    },
    get dynamic(){return dynamic;},
    get active(){return !panel.hidden;}};
}
