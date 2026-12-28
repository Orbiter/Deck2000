'use strict';

// Worker frames and model tests install the same assemblies. The solver
// reports world millimeters, so keep the origin and move the camera instead.
async function DeckRobotAssembly(resolved,surface) {
  if (surface?.closed) throw Error('This robot view is closed.');
  const missing=resolved.layers.find(l=>!l.encoded);
  if (missing) throw Error('Mesh unavailable for '+missing.instance.id+'.');
  const scene=surface?.scene||DeckModelScene.create();
  const dispose=()=>{if (!surface) scene.dispose();};
  try {
    const model=await scene.mount(resolved);
    if (!model || surface?.closed) throw Error('The model changed during loading.');
    if (surface) {
      model.group.quaternion.identity();
      scene.highlight();
      DeckModelScene.fit(model);
    }
    const center=model.group.position.clone().negate();
    model.group.position.set(0,0,0);
    return {scene,model,group:model.group,center,dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}

// Only overlays belong here. Their geometry is private, separate from the
// reference-counted model meshes. Contacts already use world coordinates.
function DeckRobotWorld({terrain,assembly,grid,ground=0,targets,payload,mark}) {
  const T=THREE,group=new T.Group();
  let floor,marker,target,wall,weight;
  const objects=terrain && DeckTerrainMesh(terrain,assembly);
  if (objects) {
    objects.position.z=ground;
    group.add(objects);
  }
  function lines(points,color,style) {
    const item=new T.LineSegments(undefined,new T.LineBasicMaterial({color,...style}));
    item.geometry.setFromPoints(points);
    group.add(item);
    return item;
  }
  if (grid) {
    const points=[];
    for (let i=-grid.span;i<=grid.span;i+=grid.step) {
      for (const n of [-grid.span,grid.span]) points.push(new T.Vector3(i,n,0));
      for (const n of [-grid.span,grid.span]) points.push(new T.Vector3(n,i,0));
    }
    floor=lines(points,0x8999af,{transparent:true,opacity:.38});
  }
  if (mark) {
    marker=lines([0,1,2].flatMap(k=>[-1,1].map(s=>new T.Vector3().setComponent(k,s*mark))),
      0xffae00,{depthTest:false});
    marker.renderOrder=10;
  }
  if (targets) {
    const cube=new T.OBJLoader().parse([
      'v -.5 -.5 -.5','v .5 -.5 -.5','v .5 .5 -.5','v -.5 .5 -.5',
      'v -.5 -.5 .5','v .5 -.5 .5','v .5 .5 .5','v -.5 .5 .5',
      'f 4 3 2 1','f 5 6 7 8','f 1 2 6 5','f 2 3 7 6','f 3 4 8 7','f 4 1 5 8'
    ].join('\n')).children[0].geometry;
    const obstacle=color=>new T.Mesh(cube,
      new T.MeshStandardMaterial({color,transparent:true,opacity:.32,depthWrite:false}));
    target=obstacle(0xe08938);
    wall=obstacle(0x5486a2);
    group.add(target,wall);
  }
  if (payload) {
    weight=new T.OBJLoader().parse('v -10 -10 0\nv 10 -10 0\nv 10 10 0\nv -10 10 0\nv 0 0 14\nf 1 2 5\nf 2 3 5\nf 3 4 5\nf 4 1 5\nf 4 3 2 1');
    weight.traverse(m=>{if (m.isMesh) m.material=new T.MeshStandardMaterial({color:'#ffbd25',side:T.DoubleSide});});
    group.add(weight);
  }
  function update({focus,collisions,floorZ=ground,environment,centroid,load},mode) {
    objects?.userData.update(collisions,!!mode);
    if (floor) {
      const snap=n=>Math.round(n/grid.step)*grid.step;
      floor.visible=floorZ!==null && mode!=='explode';
      floor.position.set(snap(focus.x),snap(focus.y),floorZ??ground);
    }
    if (marker) {
      marker.visible=!!centroid && !mode;
      if (marker.visible) marker.position.fromArray(centroid);
    }
    if (weight) {
      weight.visible=!!load && !mode;
      if (weight.visible) {
        weight.position.copy(load.position);
        weight.quaternion.copy(load.orientation);
      }
    }
    if (target) {
      const v=environment?.values;
      target.visible=!!(v?.width && v.height) && !mode;
      wall.visible=!!v?.wall && !mode;
      if (target.visible) {
        target.position.set(environment.center,-v.distance-60,v.height/2);
        target.scale.set(v.width,120,v.height);
      }
      if (wall.visible) {
        wall.position.set(focus.x,-v.wall-2,targets);
        wall.scale.set(8*targets,4,2*targets);
      }
    }
  }
  function dispose() {
    const resources=new Set();
    group.traverse(node=>{
      if (node.geometry) resources.add(node.geometry);
      if (node.material) resources.add(node.material);
    });
    for (const resource of resources) resource.dispose();
    group.clear();
  }
  return {group,update,dispose};
}

// A single owner for camera interaction, inspection buttons, resize,
// selection and teardown. Drawing never advances the simulation clock.
function DeckRobotView({box,svg,caption,explode,lid,reset,selection,points,state,home,
    prepare,build,project,available=()=>true,label,cover,caption3D,caption2D}) {
  let drag,mode,sample,view,assembly,world,canvas,detach,closed=false;
  const buttons=[];
  function button(text) {
    const node=document.createElement('button');
    node.className='btn';
    node.textContent=text;
    explode.parentElement.insertBefore(node,explode);
    buttons.push(node);
    return node;
  }
  reset??=button('Reset view');
  if (cover) lid??=button('Open '+cover);
  const alive=()=>!closed;
  const projection=()=>points && selection?.projection(svg,points);
  detach=projection();
  function release() {
    detach?.();
    detach=null;
    canvas?.remove();
    world?.dispose();
    assembly?.dispose();
    view=world=assembly=canvas=null;
  }
  function fallback(error) {
    if (!alive()) return;
    release();
    if (svg.style) svg.style.display='';
    detach=projection();
    caption.textContent=caption2D(error);
    controls();
    redraw();
  }
  function redraw() {
    if (!alive() || !sample || !available()) return;
    if (!assembly) return project(sample,state,mode);
    try {
      view.framing=assembly.frame(sample,mode);
      world.update(view.framing,mode);
      DeckModelScene.render(view);
      if (selection && !detach && view.camera) {
        // Attaching immediately paints the current selection.
        detach=selection.attach(canvas,view,()=>DeckModelScene.render(view));
      }
    } catch (error) { fallback(error); }
  }
  function controls() {
    const canInspect=!!assembly || !!points;
    explode.hidden=!canInspect;
    explode.textContent=mode==='explode'?'Assemble':'Explode';
    explode.setAttribute('aria-pressed',String(mode==='explode'));
    if (lid) {
      lid.hidden=!canInspect || !cover;
      lid.textContent=(mode==='lid'?'Close ':'Open ')+cover;
      lid.setAttribute('aria-pressed',String(mode==='lid'));
    }
    reset.hidden=!canInspect;
  }
  function toggle(next) {
    mode=mode===next?null:next;
    controls();
    redraw();
  }
  explode.onclick=()=>toggle('explode');
  if (lid) lid.onclick=()=>toggle('lid');
  reset.onclick=()=>{Object.assign(state,home);redraw();};
  controls();
  box.onpointerdown=e=>{
    if (e.button!==0 || e.isPrimary===false || (!assembly && !points)) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,...state};
    // Keep pointerup on the actual mesh canvas or projected body.
    e.target.setPointerCapture(e.pointerId);
  };
  box.onpointermove=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if (Math.hypot(dx,dy)<=4) return;
    state.angle=drag.angle-dx*.01;
    state.elevation=Math.max(-1.48,Math.min(1.48,drag.elevation+dy*.01));
    redraw();
  };
  box.onpointerup=box.onpointercancel=box.onlostpointercapture=()=>{drag=null;};
  function wheel(e) {
    if (!assembly && !points) return;
    e.preventDefault();
    const scale=e.deltaMode===1?16:e.deltaMode===2?box.clientHeight:1;
    state.zoom=Math.min(5,Math.max(.5,state.zoom*Math.exp(-e.deltaY*scale*.001)));
    redraw();
  }
  box.addEventListener?.('wheel',wheel,{passive:false});
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(redraw);
  observer?.observe(box);

  async function load() {
    await prepare?.(alive);
    if (!alive()) return;
    // A projected cover uses the same withdrawal offsets even without GL.
    if ((window.WebGL2RenderingContext || cover && points) && typeof DeckModelScene==='undefined')
      await DeckResources.script('lib/model-scene.js');
    if (!alive()) return;
    if (!window.WebGL2RenderingContext || !DeckModelScene.graphics()) throw Error('WebGL unavailable.');
    const next=await build(selection?.surface);
    if (!alive()) return next.dispose();
    assembly=next;
    world=DeckRobotWorld(next.overlays);
    canvas=selection?.surface?.canvas||document.createElement('canvas');
    if (selection?.surface) state=selection.surface.state;
    canvas.setAttribute('aria-label',label+'. Drag to rotate and scroll to zoom.');
    view={canvas,model:assembly.model,visible:true,state,world:world.group,wire:false};
    detach?.();
    detach=null;
    box.append(canvas);
    svg.style.display='none';
    caption.textContent=caption3D;
    controls();
    redraw();
  }
  const ready=load().catch(fallback);
  return {ready,redraw,draw(next){sample=next;redraw();},dispose(){
    closed=true;
    observer?.disconnect();
    box.removeEventListener?.('wheel',wheel);
    box.onpointerdown=box.onpointermove=box.onpointerup=box.onpointercancel=box.onlostpointercapture=null;
    explode.onclick=null;
    if (lid) lid.onclick=null;
    reset.onclick=null;
    for (const button of buttons) button.remove();
    release();
  }};
}
