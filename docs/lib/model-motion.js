'use strict';

// A sweep is a prescribed position, never a motor performance prediction.
// The inverse maps a handle drag onto the outbound half of the same curve.
function DeckJointSweep(joint,motion,scene,begin,preview) {
  const [lower,upper]=motion.range(joint);
  const min=preview?Math.max(preview[0],lower):lower;
  const max=preview?Math.min(preview[1],upper):upper;
  const duration=4000,limit=max||min,both=min<0 && max>0;
  function valueAt(ms) {
    const t=ms/duration;
    if (!both) return limit*Math.sin(Math.PI*t)**2;
    const wave=Math.sin(2*Math.PI*t);
    return wave*(wave<0 ? -min : max);
  }
  function timeAt(displacement) {
    const value=Math.min(max,Math.max(min,displacement));
    if (!both) return duration*Math.asin(Math.sqrt(value/limit))/Math.PI;
    return duration*(value<0 ? Math.PI+Math.asin(value/min) : Math.asin(value/max))/(2*Math.PI);
  }
  return {
    id:'sweep/'+joint.child,label:'Sweep · '+joint.child,joint,min,max,duration,loop:0,
    unit:joint.kind==='prismatic'?' mm':'°',valueAt,timeAt,begin,
    anchor:scene.anchor(joint.child,joint.kind==='revolute' && joint.pivot),
    sample(ms) { scene.frame(motion.sample(joint,valueAt(ms))); },
    end() { scene.resetPose(); }
  };
}

// One set of event handlers for the lifetime of the assembly. The active
// clock supplies commands, never a second timer. Omit an unsupported command
// and use null for a temporarily unavailable one.
function DeckModelTransport(find) {
  const bar=find('.model-transport'),row=find('.motion-row'),picker=find('.motion-source');
  const speed=find('.motion-speed'),time=find('.motion-time input'),reading=find('.motion-time output');
  const state=find('.motion-state'),note=find('.motion-note'),track=find('.motion-time');
  const test=find('[data-action="run-test"]'),travel=find('.motion-travel');
  const buttons={};
  let owner,model,actions={},seek;
  for (const id of ['play','step','stop','reset','replay','prev','next','latest']) {
    const node=buttons[id]=find('[data-motion="'+id+'"]');
    node.onclick=()=>actions[id]?.();
  }
  time.oninput=()=>seek?.(time.valueAsNumber);
  // Avoid rewriting the entire toolbar at the display frame rate.
  function set(node,key,value) {
    if (node[key]!==value) node[key]=value;
  }
  function draw(data) {
    const {message,warning,primary,axis}=data;
    actions=data.actions;
    seek=axis?.seek;
    set(bar,'hidden',!primary && !data.test && !warning && !message);
    set(row,'hidden',!primary && !data.test);
    set(state,'hidden',!message);
    set(state,'textContent',message||'');
    set(state.dataset,'phase',data.phase||'idle');
    set(note,'hidden',!warning);
    set(note,'textContent',warning||'');
    set(test,'hidden',!data.test);
    set(picker,'hidden',!!owner || !primary);
    set(speed,'hidden',!!owner || !primary);
    set(travel,'hidden',!data.joint);
    for (const [id,node] of Object.entries(buttons)) {
      set(node,'hidden',!(id in actions));
      set(node,'disabled',!actions[id]);
    }
    if (primary) {
      set(buttons.play,'textContent',primary);
      set(buttons.play,'title',primary+' · Space on the focused canvas');
      set(buttons.step,'title',data.stepTitle);
      set(buttons.reset,'title',owner?'Clear the simulation and its recorded frames':'Restore the assembled pose');
      set(buttons.replay,'title',owner?'Rerun the recorded controller inputs':'Play this motion from the beginning');
    }
    set(track,'hidden',!axis);
    if (!axis) return;
    const step=owner?'1':'any';
    if (time.step!==step) {
      time.step=step;
      time.setAttribute('aria-label',owner?'Review captured simulation frames':'Playback time');
    }
    set(time,'max',String(axis.max));
    if (time.valueAsNumber!==axis.value) time.value=axis.value;
    set(time,'disabled',!seek);
    set(time,'title',axis.hint);
    if (reading.textContent!==axis.label || !time.getAttribute('aria-valuetext')) {
      time.setAttribute('aria-valuetext',axis.label||'No frames');
      reading.textContent=axis.label;
    }
  }
  function present(data) {
    model=data;
    if (!owner) draw(model);
  }
  // The scene and its controls are lent together. A delayed worker or
  // disposal callback from a previous mount cannot reclaim either.
  function lend() {
    let status={message:'Loading controller…',actions:{}},axis;
    function update() {
      if (owner!==lease) return;
      draw({...status,axis,actions:{...status.actions,...axis?.actions}});
    }
    const lease=owner={
      controls(value) {status=value;update();},
      timeline(value) {axis=value;update();},
      toggle() {if (owner===lease) actions.play?.();},
      restore() {
        if (owner!==lease) return;
        owner=null;
        draw(model);
      }
    };
    update();
    return lease;
  }
  return {present,lend,toggle(){
    if (owner) return;
    if (actions.play) actions.play();
    else if (!test.hidden) test.click();
  }};
}

function DeckModelMotion(view,find,session) {
  const {clock,panel}=view;
  const transport=DeckModelTransport(find);
  const bar=find('.model-transport'),picker=find('.motion-source'),speed=find('.motion-speed');
  const slider=find('.motion-travel input'),value=find('.motion-travel output');
  const handle=find('.motion-handle');
  const test={visible:false,pending:false};
  function marker(label,name) {
    const node=document.createElement('span');
    node.className='motion-marker '+name;
    node.title=label;
    node.hidden=true;
    panel.append(node);
    return node;
  }
  const center=marker('Center of mass','mass-center'),point=marker('Applied load','load-point');
  const displacement=document.createElement('span');
  displacement.className='motion-offset';
  displacement.hidden=true;
  bar.append(displacement);
  panel.append(handle);
  let sources,displayed,rig,drag,editing;
  function suspend() {
    if (editing || !(clock.active || view.resetPip?.active())) return;
    const {source,time,playing,active}=clock;
    const ticket=editing={source,time};
    clock.reset();
    const restore=view.resetPip?.suspend();
    return ()=>{
      if (editing!==ticket) return;
      editing=null;
      update();
      if (source!==clock.source || clock.active || view.previewing || view.session.probe) return;
      restore?.();
      if (active) clock.seek(time);
      if (playing) clock.play();
    };
  }

  function sweeps(neutral) {
    rig=null;
    const {model,sourceId}=neutral;
    if (!model.mechanism && !DeckRobotConfigs.get(sourceId)?.joints) return {sources:[]};
    rig=DeckMechanism.prepare(DeckMechanism.captureResolved(neutral,[],DeckPages.entries),[]);
    const motion=DeckPrescribedMotion(rig);
    const limited=new Set(rig.joints.filter(j=>j.limits).map(j=>j.driver));
    const sources=rig.joints.filter(j=>j.kind!=='fixed').map(j=>
      DeckJointSweep(j,motion,view.scene,()=>view.resetPip?.neutral(),
        !limited.has(j.driver) && DeckModelPlayback.previewRange(sourceId,j)));
    // Implicit presets lose only the affected joints when a clone changes.
    // An explicit mechanism replaces the preset deliberately.
    if (!model.mechanism && model!==modelCatalog[sourceId]) {
      const {instances}=modelCatalog[sourceId];
      const original={source:sourceId,bodies:instances,joints:[]};
      DeckRobotConfigs.populate(original,instances);
      const missing=original.joints.find(j=>j.driver && !sources.some(s=>s.joint.child===j.child));
      if (missing) return {sources,warning:'Sweep unavailable for “'+missing.child+
        '”. Check the link and its drive “'+missing.driver+'” under Joints and mass.'};
    }
    return {sources};
  }
  function selection() {
    // When only sweeps are available, follow a selected link or its payload.
    // Selecting a part while paused must leave the exact frame untouched.
    if (!rig || clock.active || editing || view.previewing || view.session.probe || !clock.sources[0]?.joint) return;
    const owner=rig.links.find(link=>link.members.includes(session.focusedId))?.id;
    const match=clock.sources.find(s=>s.joint?.child===owner) ||
      clock.sources.find(s=>s.joint?.driver===session.focusedId);
    if (match) clock.choose(match.id);
  }

  function configuring() {
    return test.visible && !clock.active && !clock.sources.some(s=>s.record);
  }
  function update() {
    const {source,warning}=clock;
    if (clock.active || editing && editing.source!==source) editing=null;
    if (sources!==clock.sources) {
      editing=drag=null;
      handle.hidden=true;
      sources=clock.sources;
      picker.replaceChildren();
      for (const option of sources) picker.add(new Option(option.label,option.id));
    }
    const ready=source && !test.pending && !configuring();
    const phase=clock.playing?'Playing':!clock.active?'Ready':clock.time===source.duration?'Finished':'Paused';
    const message=test.pending?'Calculating mechanical test…':
      editing?'Editing at rest · Select to return to '+(editing.time/1000).toFixed(3)+' s':
      test.visible && !ready?'Dynamics · Check the load and test settings':
      source?.record ? (session.reviewing?'Read-only replay':'Run')+' '+source.record.number+
        ' · Mechanical revision '+source.record.revision+' · '+phase:
        source?(source.joint?'Joint sweep':'Animation')+' · '+phase:'';
    transport.present({
      message,warning,phase:clock.playing?'live':clock.active?'paused':'idle',
      test:(test.visible || test.pending) && !session.reviewing,
      primary:ready && (clock.playing?'Pause':clock.active && clock.time<source.duration?'Resume':'Play'),
      joint:ready && source.joint,
      stepTitle:source?.record?'Advance one recorded sample':'Advance one frame at 60 fps',
      actions:ready?{play,reset,replay,prev:clock.time>0?previous:null,step:clock.time<source.duration?next:null}:{},
      axis:ready && {value:clock.time,max:source.duration,label:(clock.time/1000).toFixed(3)+' s',
        hint:'Seek within '+(source.duration/1000).toFixed(3)+' s',seek:clock.seek}
    });
    if (source!==displayed) {
      displayed=source;
      handle.hidden=true;
      if (source) picker.value=source.id;
      if (source?.joint) {
        const {joint,min,max,unit}=source;
        find('.motion-travel span').textContent='Preview · '+joint.driver+' · '+joint.axis;
        slider.min=min;
        slider.max=max;
        slider.title=handle.title=joint.child+' · '+min.toFixed(1)+' to '+max.toFixed(1)+unit+' · Prescribed travel';
        handle.setAttribute('aria-valuemin',min);
        handle.setAttribute('aria-valuemax',max);
      }
    }
    if (!source) return;
    if (speed.value!==String(clock.speed)) speed.value=String(clock.speed);
    if (!source.joint) return;
    const displacement=source.valueAt(clock.time);
    slider.value=displacement;
    value.textContent=displacement.toFixed(1)+source.unit;
    slider.setAttribute('aria-valuetext',value.textContent);
    handle.setAttribute('aria-valuenow',displacement);
    handle.setAttribute('aria-valuetext',value.textContent);
  }
  picker.onchange=()=>clock.choose(picker.value);
  speed.onchange=()=>clock.rate(Number(speed.value));
  slider.oninput=()=>clock.seek(clock.source.timeAt(slider.valueAsNumber));
  function play() {clock.playing?clock.pause():clock.play();}
  function previous() {clock.seek(clock.source.previous?.(clock.time)??clock.time-1000/60);}
  function next() {clock.seek(clock.source.next?.(clock.time)??clock.time+1000/60);}
  function replay() {clock.seek(0);clock.play();}
  function reset() {
    editing=null;
    clock.reset();
    view.resetPip?.();
    view.session.assembled();
  }
  function testState(changes) {
    Object.assign(test,changes);
    if (changes.pending) reset();
    else update();
  }

  // An accepted history is another clock source. The solver has finished
  // before the first sample, so backtracking never integrates backwards.
  function experiment(record,report) {
    const {rig,frames,duration}=record.result;
    const {sources,warning,source}=clock;
    const {target,support}=rig.test;
    const follow=support==='free';
    const {group}=view.model;
    const shift=new THREE.Vector3();
    const byTime=new Map(frames.map(f=>[f.ms,f]));
    const offsets=frames.map(f=>f.ms);
    function translate(frame) {
      if (!follow) return;
      group.position.sub(shift);
      shift.set(0,0,0);
      displacement.hidden=!frame;
      if (frame) {
        shift.fromArray(rig.properties.centerMm).sub(new THREE.Vector3(...frame.rigid.center));
        group.position.add(shift);
        displacement.textContent='Following center · ΔXYZ '+shift.toArray().map(v=>+(-v).toFixed(2)).join(' / ')+' mm';
      }
    }
    const result={
      id:'test',label:'Dynamics · '+target,duration,record,
      frameTime:ms=>offsets.findLast(t=>t<=ms),
      previous:ms=>offsets.findLast(t=>t<ms)??0,
      next:ms=>offsets.find(t=>t>ms)??duration,
      begin() {view.resetPip?.neutral();},
      sample(ms) {
        const frame=byTime.get(ms);
        result.live=frame.rigid;
        translate(frame);
        view.scene.frame(frame.mechanism);
        report(frame);
      },
      end() {
        result.live=null;
        translate();
        view.scene.resetPose();
        report(null);
      }
    };
    clock.reset();
    clock.install(session.reviewing?[result]:[result,...sources],session.reviewing?'':warning);
    clock.play();
    return ()=>{
      if (!clock.sources.includes(result)) return;
      clock.reset();
      clock.install(sources,warning);
      if (source) clock.choose(source.id);
    };
  }
  function pin(node,position) {
    node.hidden=!position;
    if (!position) return;
    const p=position.add(view.model.group.position).applyMatrix4(view.projection);
    node.style.left=(1+p.x)*50+'%';
    node.style.top=(1-p.y)*50+'%';
  }
  // Pin a separate travel handle to the projected pivot. Construction
  // handles never write a motion value to the neutral placement fields.
  function project() {
    const {source}=clock;
    const live=!view.previewing && source?.live;
    pin(center,live && new THREE.Vector3(...live.center));
    pin(point,live && [...live.force,...live.torque].some(Boolean) && new THREE.Vector3(...live.loadPoint));
    const visible=!test.pending && !configuring() && source?.joint && view.session.inspect && !view.previewing && !view.session.probe &&
      (clock.active || session.focusedId && (session.focusedId===source.joint.driver ||
        rig.links.find(link=>link.id===source.joint.child)?.members.includes(session.focusedId)));
    pin(handle,visible && source.anchor());
  }
  handle.setAttribute('role','slider');
  handle.onpointerdown=e=>{
    if (e.button!==0 || !clock.source?.joint || drag) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const source=clock.source;
    drag={source,id:e.pointerId,x:e.clientX,time:clock.time,playing:clock.playing,active:clock.active};
    clock.pause();
  };
  handle.onpointermove=e=>{
    if (!drag || e.pointerId!==drag.id || drag.source!==clock.source) return;
    const {source,x,time}=drag;
    const delta=(e.clientX-x)/Math.max(120,Math.min(300,panel.clientWidth*.55));
    clock.seek(source.timeAt(source.valueAt(time)+delta*(source.max-source.min)));
  };
  handle.onpointerup=e=>{if (drag?.id===e.pointerId) drag=null;};
  handle.onpointercancel=handle.onlostpointercapture=e=>{
    if (!drag || e.pointerId!==drag.id) return;
    const previous=drag;
    drag=null;
    if (clock.source!==previous.source) return;
    if (!previous.active) return clock.reset();
    clock.seek(previous.time);
    if (previous.playing) clock.play();
  };
  handle.onkeydown=e=>{
    const {source}=clock;
    if (!source?.joint) return;
    const sign={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
    if (!sign && e.key!=='Home' && e.key!=='End') return;
    e.preventDefault();
    const target=e.key==='Home'?source.min:e.key==='End'?source.max:
      source.valueAt(clock.time)+sign*(e.shiftKey ? .1 : 1);
    clock.seek(source.timeAt(target));
  };
  return {sweeps,update,suspend,selection,project,experiment,transport,testState,
    close() {handle.remove();center.remove();point.remove();}};
}
