'use strict';

// Presentation state only. The experiment owns the authoritative timeline.
// Keep a smaller window than the numerical history because a frame can also
// include instrument displays, bus transactions and articulated poses.
const DeckWorkbenchTools=(()=>{
  function timeline(limit=200) {
    const frames=[];
    function append(frame) {
      if (!frame || frame.now<frames.at(-1)?.now) frames.length=0;
      if (!frame || frame===frames.at(-1)) return;
      if (frame.now===frames.at(-1)?.now) frames.pop();
      frames.push(frame);
      if (frames.length>limit) frames.shift();
    }
    return {append,at:i=>frames.at(i),index:frame=>frames.indexOf(frame),get length(){return frames.length;}};
  }

  // Keep the two ID spaces separate. A personal model can have matching
  // names without a binding, or a renamed device bound to a different body.
  function project(plan,assembly) {
    const parts=plan.base?.parts||plan.resolved.parts;
    const rig=plan.routing?.mechanism,fixture=plan.routing?.fixture;
    const devices=new Map(parts.map(p=>[p.id,{part:p}]));
    const bodies=new Map();
    const instances=rig?.bodies||assembly?.bodies||fixture?.groups.flatMap(g=>g.members.map(m=>m.instance))||[];
    for (const body of instances) bodies.set(body.id,{body});
    function bind(device,id) {
      const row=devices.get(device),item=bodies.get(id);
      if (!row || !item || row.body || item.part) return;
      row.body=item.body;
      bodies.set(id,row);
    }
    for (const {device,body} of rig?.bindings||assembly?.bindings||[]) bind(device,body);
    if (fixture && !assembly && !rig) {
      for (const p of parts) {
        const id=p.modelInstance||p.id,body=bodies.get(id)?.body;
        if (body?.helper===p.definition) bind(p.id,id);
      }
    }
    return {devices,bodies};
  }

  function readings(plan,device) {
    if (!device || !plan.channels) return [];
    const select=[device+'/', ...['voltage','load','network','feed'].map(k=>k+'/'+device+'/')];
    if (device===plan.routing?.imuId) select.push('imu/');
    return [...plan.channels.outputs.values()].filter(({id})=>select.some(p=>id.startsWith(p)) ||
      id==='motion' && plan.out?.split('/')[0]===device);
  }

  // Use the viewer's depth-tested triangle picker on the posed meshes.
  // Never write selection colors or preview transforms to a design.
  function selection(pick) {
    const views=new Set();
    let selected;
    function select(id) {
      if (id===selected) return;
      selected=id;
      for (const draw of views) draw();
    }
    // A drag that comes back to the starting point is still an orbit.
    // The projected body centers and WebGL canvas share this distinction.
    function onTap(surface,tap) {
      let start;
      function down(e) {
        start=e.button===0 && e.isPrimary!==false?e:null;
      }
      function move(e) {
        if (start && start.pointerId===e.pointerId &&
            Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>4) start=null;
      }
      function cancel() {start=null;}
      function up(e) {
        move(e);
        if (!start || start.pointerId!==e.pointerId) return;
        start=null;
        tap(e);
      }
      const events={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:cancel};
      for (const [type,fn] of Object.entries(events)) surface.addEventListener(type,fn);
      return ()=>{for (const [type,fn] of Object.entries(events)) surface.removeEventListener(type,fn);};
    }
    function projection(svg,points) {
      function highlight() {
        for (const node of points) node.toggleAttribute('data-current',node.dataset.body===selected);
      }
      const stop=onTap(svg,e=>{
        const id=e.target.dataset.body;
        if (id) pick(id);
      });
      views.add(highlight);
      highlight();
      return ()=>{views.delete(highlight);stop();};
    }
    function attach(canvas,group,camera,layers,redraw) {
      const meshes=[],colors=new Map();
      for (const {id,node} of layers) node.traverse(mesh=>{
        if (!mesh.isMesh) return;
        mesh.userData.instanceId=id;
        meshes.push(mesh);
        const color=mesh.material.emissive;
        if (color && !colors.has(color)) colors.set(color,{id,base:color.clone()});
      });
      function highlight() {
        for (const [color,{id,base}] of colors) {
          if (id===selected) color.setHex(0xb87504);
          else color.copy(base);
        }
        redraw();
      }
      const stop=onTap(canvas,e=>{
        const rect=canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        camera.updateMatrixWorld();
        const projection=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
        const hit=pickAssembly({model:{group,meshes},session:{},projection},
          2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
        if (hit) pick(hit.id);
      });
      views.add(highlight);
      highlight();
      return ()=>{
        views.delete(highlight);
        stop();
        for (const [color,{base}] of colors) color.copy(base);
      };
    }
    return {attach,projection,select};
  }

  return {timeline,project,readings,selection};
})();
if (typeof module!=='undefined') module.exports=DeckWorkbenchTools;
