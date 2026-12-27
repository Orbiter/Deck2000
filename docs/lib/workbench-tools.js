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
      let start;
      function down(e) {start=e.button===0?[e.clientX,e.clientY]:null;}
      function up(e) {
        if (!start || Math.hypot(e.clientX-start[0],e.clientY-start[1])>4) return;
        const rect=canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        camera.updateMatrixWorld();
        const projection=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
        const hit=pickAssembly({model:{group,meshes},session:{},projection},
          2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
        if (hit) pick(hit.id);
      }
      canvas.addEventListener('pointerdown',down);
      canvas.addEventListener('pointerup',up);
      views.add(highlight);
      highlight();
      return ()=>{
        views.delete(highlight);
        canvas.removeEventListener('pointerdown',down);
        canvas.removeEventListener('pointerup',up);
        for (const [color,{base}] of colors) color.copy(base);
      };
    }
    return {attach,select};
  }

  function viewport(svg,bounds,click) {
    let cx,cy,width,drag;
    function show() {
      const w=svg.clientWidth,h=svg.clientHeight;
      if (!w || !h) return;
      const height=width*h/w;
      svg.setAttribute('viewBox',[cx-width/2,cy-height/2,width,height].join(' '));
    }
    function fit() {
      const {x,y,w,h}=bounds;
      cx=x+w/2;cy=y+h/2;
      width=Math.max(w,h*(svg.clientWidth/(svg.clientHeight||1)))*1.03;
      show();
    }
    function zoom(factor,x=0,y=0) {
      const next=Math.min(5*Math.max(bounds.w,bounds.h),Math.max(60,width*factor));
      cx+=x*(width-next);cy+=y*(width-next);
      width=next;show();
    }
    svg.addEventListener('wheel',e=>{
      const r=svg.getBoundingClientRect();
      e.preventDefault();
      zoom(Math.exp(e.deltaY*.001),(e.clientX-r.left-r.width/2)/r.width,(e.clientY-r.top-r.height/2)/r.width);
    },{passive:false});
    svg.onpointerdown=e=>{
      if (e.button!==0) return;
      drag={x:e.clientX,y:e.clientY,cx,cy,target:e.target};
      svg.setPointerCapture(e.pointerId);
    };
    svg.onpointermove=e=>{
      if (!drag) return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if (!drag.moved && Math.hypot(dx,dy)<4) return;
      drag.moved=true;
      cx=drag.cx-dx*width/svg.clientWidth;cy=drag.cy-dy*width/svg.clientWidth;
      show();
    };
    svg.onpointerup=()=>{if (drag && !drag.moved) click(drag.target);drag=null;};
    svg.onlostpointercapture=()=>{drag=null;};
    svg.onkeydown=e=>{
      if (e.key==='Home') fit();
      else if (['+','=','-'].includes(e.key)) zoom(e.key==='-'?1.3:1/1.3);
      else return;
      e.preventDefault();
    };
    new ResizeObserver(fit).observe(svg);
    fit();
    return {fit,zoom};
  }
  return {timeline,project,readings,selection,viewport};
})();
if (typeof module!=='undefined') module.exports=DeckWorkbenchTools;
