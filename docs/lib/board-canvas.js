'use strict';

// One interaction controller per full-size breadboard. The view owns SVG
// geometry, the session owns revisions and the workspace interprets taps.
const DeckBoardCanvas=(()=>{
  const B=DeckBoard,P=DeckPlacement,V=DeckBoardView;
  const mounted=new WeakMap();

  function mount(svg,{name=String,controls={},pick,moveComponent,moveWire,operate,edit,canMove=()=>true,disabled}={}) {
    mounted.get(svg)?.dispose();
    const listeners=new AbortController();
    const on=(node,type,fn,options)=>node?.addEventListener(type,fn,{...options,signal:listeners.signal});
    let session,data,result,selection,view,gesture,hint,timer;
    let contacts,hovered,simulation,reading,assignments=[];
    let camera,autoFit=true,width,height;
    const position=id=>data.layout.positions[B.positionKey(id)];
    const part=id=>B.connections.part(data,id);

    // The IDE waits for its file write before publishing. Pass it the
    // same command for the initial edit and any retry after recovery.
    const commit=command=>session && (edit?edit(command):command(session));
    const {undo,redo}=controls;
    function refreshHistory(locked=!!disabled?.()) {
      if (undo && redo) DeckHistoryControls.refresh(session,undo,redo,locked);
    }
    function shortcut(event) {
      if (undo && redo && !gesture) DeckHistoryControls.handle(event,undo,redo);
    }
    on(undo,'click',()=>commit(edits=>edits.undo()));
    on(redo,'click',()=>commit(edits=>edits.redo()));

    function show() {
      if (!camera || !svg.clientWidth || !svg.clientHeight) return;
      width=svg.clientWidth;height=svg.clientHeight;
      const {x,y,scale}=camera,w=width/scale,h=height/scale;
      svg.setAttribute('viewBox',[x-w/2,y-h/2,w,h].join(' '));
    }
    function fit() {
      cancel();
      autoFit=true;
      if (!data || !svg.clientWidth || !svg.clientHeight) return;
      const {x,y,w,h}=V.bounds(data);
      camera={x:x+w/2,y:y+h/2,scale:Math.min(svg.clientWidth/w,svg.clientHeight/h,1.8)};
      show();
    }
    function frame(id,onlyIfOutside=false) {
      leave();
      if (!camera || !part(id) || !svg.clientWidth || !svg.clientHeight) return;
      const [x,y]=position(id),[w,h]=P.size(data,part(id));
      if (onlyIfOutside) {
        if (Math.abs(x+w/2-camera.x)+w/2>svg.clientWidth/2/camera.scale ||
            Math.abs(y+h/2-camera.y)+h/2>svg.clientHeight/2/camera.scale) fit();
        return;
      }
      autoFit=false;
      camera={x:x+w/2,y:y+h/2,scale:Math.min(1.35,svg.clientWidth/(w+70),svg.clientHeight/(h+60))};
      show();
    }
    function locate(ref) {
      const xy=view?.location(ref);
      if (!xy) return false;
      cancel();
      autoFit=false;
      camera={x:xy[0],y:xy[1],scale:Math.max(camera?.scale||0,1.35)};
      show();
      svg.focus({preventScroll:true});
      return true;
    }
    // Both wheel zoom and two-finger gestures pin the same point on the
    // drawing to the cursor or the midpoint between the fingers.
    function transform(start,factor,from,to=from) {
      const scale=Math.min(8,Math.max(.0001,start.scale*factor));
      camera={x:start.x+from.x/start.scale-to.x/scale,y:start.y+from.y/start.scale-to.y/scale,scale};
      autoFit=false;
      show();
    }
    function zoom(factor,center={x:0,y:0}) {
      if (camera && !gesture) {
        leave();
        transform(camera,factor,center);
      }
    }
    function screen(e) {
      const r=svg.getBoundingClientRect();
      return {x:((e.clientX-r.left)/r.width-.5)*svg.clientWidth,
        y:((e.clientY-r.top)/r.height-.5)*svg.clientHeight};
    }
    function point(e) {
      const p=svg.createSVGPoint();
      p.x=e.clientX;p.y=e.clientY;
      return p.matrixTransform(svg.getScreenCTM().inverse());
    }
    function message(value,error=false,temporary=false) {
      if (!hint && !value) return;
      if (!hint) {
        hint=document.createElement('div');
        hint.className='wire-hint';
        hint.setAttribute('role','status');
        svg.parentElement.append(hint);
      }
      clearTimeout(timer);
      hint.hidden=!value;
      // Announce edits, not changes to a live reading under the pointer.
      hint.setAttribute('aria-live',hovered?'off':'polite');
      if (hint.textContent!==value) hint.textContent=value;
      hint.toggleAttribute('data-error',error);
      if (temporary) timer=setTimeout(()=>{hint.hidden=true;},3000);
    }
    function hitTest(target) {
      const node=target.closest('[data-plug]');
      let plug=view.plugs.get(node);
      // Shared terminals have overlapping handles. Never let SVG paint
      // order silently choose which of several leads gets disconnected.
      if (plug?.peers.length>1) {
        const chosen=plug.peers.find(p=>p.link.id===selection.link);
        if (!chosen) return {node,hit:{pin:B.key(plug.link[plug.end]),shared:true}};
        plug=chosen;
      }
      const link=plug?.link || contacts.link(target.closest('[data-link]')?.dataset.link);
      const pin=link?B.key(link[plug?.end||'a']):target.closest('[data-end]')?.dataset.end;
      const body=target.closest('[data-part]')?.dataset.part || target.closest('[data-grip]')?.dataset.grip;
      return {node,plug,link,hit:{pin,link:link?.id,part:body,plug:plug?.end}};
    }
    function leave() {
      if (!hovered) return;
      hovered=null;
      view.hover();
      message('');
    }
    function showReading() {
      if (!hovered) return;
      const {pin,text,open,cable}=hovered;
      const value=reading && !open && !cable && DeckBoardContacts.voltage(reading(simulation.net(pin)));
      const names=assignments.filter(p=>p.id===pin).map(p=>p.label);
      const content=text+(names.length?' · Probe '+names.join(' + '):'')+
        (open?' · Open in simulation':value?' · Simulated '+value:'');
      if (!hint || hint.hidden || hint.textContent!==content) message(content);
    }
    function inspect(e) {
      if (gesture || !view || e.pointerType==='touch') return;
      const {plug,link,hit:{pin,shared}}=hitTest(e.target);
      if (!pin) return leave();
      const text=shared && canMove()?contacts.endpoint(pin)+' · Select a wire before moving a shared end.':
        plug && canMove()?contacts.plugTitle(link,plug.end):link?contacts.wireTitle(link):contacts.describe(pin);
      const open=link && simulation && !DeckBoardContacts.forResult(simulation).link(link.id);
      const cable=link?.kind==='cable';
      hovered={pin,text,open,cable};
      view.hover(open || cable?undefined:pin,simulation);
      showReading();
      positionHint(e);
    }
    function positionHint(e) {
      hint.toggleAttribute('data-low',e.clientY-svg.getBoundingClientRect().top<80);
    }
    function mark(active,signals) {
      if (simulation!==active) leave();
      simulation=active;
      reading=null;
      view?.mark(signals);
    }
    function refresh(read) {
      if (!simulation) return;
      reading=read;
      view?.refresh(read);
      showReading();
    }
    function probes(list) {
      assignments=list;
      view?.probes(list);
      showReading();
    }
    function restore(g) {
      g.preview?.remove();
      if (g.moving && g.part) view.move(g.part);
      message('');
    }
    function cancel() {
      leave();
      const g=gesture;
      if (!g) return;
      gesture=null;
      restore(g);
      for (const id of g.points.keys()) if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
    }
    function pinch(points) {
      const [a,b]=points.values();
      return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function start(e) {
      if (!view || !camera || e.button!==0 || !svg.getScreenCTM()) return;
      const id=e.pointerId,at=screen(e);
      if (gesture) {
        if (!gesture.touch || e.pointerType!=='touch' || gesture.points.size!==1 || gesture.points.has(id)) return;
        // A second finger cancels a placement before starting navigation.
        const {points}=gesture;
        restore(gesture);
        points.set(id,at);
        gesture={points,camera,pinch:pinch(points)};
        svg.setPointerCapture(id);
        return;
      }
      if (!e.isPrimary) return;
      svg.focus({preventScroll:true});
      leave();
      const {node,plug,hit}=hitTest(e.target);
      const movable=canMove();
      const target=movable && !hit.pin && e.target.closest('[data-operate]');
      const operation=target && operate?.(target);
      const movingPart=!operation && movable && moveComponent && !hit.pin && hit.part;
      gesture={points:new Map([[id,at]]),touch:e.pointerType==='touch',camera,at,hit,plug:movable && plug,part:movingPart,
        operation,start:point(e),threshold:plug?Math.min(4,node.getBoundingClientRect().width*.4):4};
      svg.setPointerCapture(id);
    }
    function previewWire(g,e,xy) {
      const {link,end}=g.plug;
      g.preview??=g.plug.preview();
      const r=svg.getBoundingClientRect();
      const inside=e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom;
      const snap=inside && view.wireTarget(xy),target=snap?.ref,key=target?B.key(target):'';
      if (key!==g.key) {
        g.key=key;
        g.target=target;
        Object.assign(g,{error:null},P.previewWire(data,link.id,end,target));
        const where=target && contacts.endpoint(target);
        if (g.error) {
          if (where && !g.error.includes(key)) g.error=where+' · '+g.error;
          message(g.error,true);
        } else message((g.changed?'Move to ':'Keep at ')+where);
      }
      g.preview.move(snap?.xy||xy,!!g.error,snap?.scale);
    }
    function update(e) {
      const g=gesture;
      if (!g?.points.has(e.pointerId)) return;
      if (session.data!==data || !svg.getScreenCTM()) return cancel();
      const at=screen(e);
      g.points.set(e.pointerId,at);
      if (g.pinch) {
        const {center,distance}=pinch(g.points);
        transform(g.camera,distance/g.pinch.distance,g.pinch.center,center);
        return;
      }
      if (!g.moving && Math.hypot(at.x-g.at.x,at.y-g.at.y)<g.threshold) return;
      g.moving=true;
      if (g.operation) return g.operation.move?.(e);
      if (g.hit.shared && canMove()) {
        g.error='Select a wire before moving a shared end.';
        return message(g.error,true);
      }
      if (!g.plug && !g.part) return transform(g.camera,1,g.at,at);
      const reason=disabled?.();
      if (reason) {cancel();message(reason,true,true);return;}
      const {x,y}=point(e);
      if (g.plug) previewWire(g,e,[x,y]);
      else {
        const [left,top]=position(g.part);
        g.xy=[left+x-g.start.x,top+y-g.start.y].map(Math.round);
        const hit=P.preview(data,g.part,g.xy);
        view.move(g.part,hit);
        g.error=hit.error;
        const anchor=hit.targets?.values().next().value;
        message(g.error || (anchor?'Insert at '+contacts.label(anchor):'Move '+g.part),!!g.error);
      }
      positionHint(e);
    }
    function finish(e) {
      const g=gesture;
      if (!g?.points.has(e.pointerId)) return;
      update(e);
      if (gesture!==g) return;
      cancel();
      if (g.pinch) return;
      if (g.operation) return g.operation.finish(e,g.moving);
      if (!g.moving) return pick?.(g.hit,e);
      if (g.error) return message(g.error,true,true);
      if (g.plug && g.changed) {
        const {link,end}=g.plug;
        moveWire(link.id,end,g.target);
      } else if (g.part) moveComponent(g.part,g.xy);
    }
    function draw(edits,selected={}) {
      cancel();
      message('');
      // Never reframe on ordinary edits. In particular a board which the
      // user just placed must stay under the pointer after the redraw.
      if (edits!==session) {camera=null;autoFit=true;assignments=[];}
      session=edits;
      refreshHistory();
      data=edits.data;
      result=edits.result;
      contacts=DeckBoardContacts.forResult(result);
      simulation=reading=undefined;
      selection=selected;
      view=V.draw(svg,data,result,{...selected,readOnly:!moveComponent},name,{wireEnds:!!moveWire});
      if (assignments.length) view.probes(assignments);
      if (!camera) fit();
    }
    function select(next) {
      selection=next;
      view?.select(next);
    }
    function keys(e) {
      if (e.defaultPrevented || e.isComposing || e.altKey || gesture || !view) return;
      if (e.ctrlKey || e.metaKey) return shortcut(e);
      const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
      if (e.key==='Home') fit();
      else if (['+','=','-'].includes(e.key)) zoom(e.key==='-' ? .8 : 1.25);
      else if (dir && canMove() && moveComponent && selection.part && !disabled?.()) {
        const id=selection.part,step=P.nudge(data,part(id),e.shiftKey);
        moveComponent(id,position(id).map((v,i)=>v+dir[i]*step));
      } else if (dir && camera) transform(camera,1,{x:0,y:0},{x:-dir[0]*40,y:-dir[1]*40});
      else return;
      e.preventDefault();
    }
    on(svg,'pointerdown',start);
    on(svg,'pointermove',update);
    on(svg,'pointerup',finish);
    for (const type of ['pointercancel','lostpointercapture'])
      on(svg,type,e=>{if (gesture?.points.has(e.pointerId)) cancel();});
    on(svg,'pointerover',inspect);
    on(svg,'pointerleave',leave);
    on(svg,'wheel',e=>{
      if (!camera) return;
      e.preventDefault();
      const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?svg.clientHeight:1);
      zoom(Math.exp(-Math.max(-.5,Math.min(.5,dy*.0015))),screen(e));
    },{passive:false});
    on(svg,'keydown',keys);
    on(document,'keydown',e=>{
      if (!gesture) return;
      if (e.key==='Escape') {e.stopPropagation();e.preventDefault();cancel();}
      else if (DeckHistoryControls.shortcut(e)) e.preventDefault();
    },{capture:true});
    on(window,'blur',cancel);
    on(window,'pagehide',cancel);
    on(controls.fit,'click',fit);
    on(controls.zoomIn,'click',()=>zoom(1.25));
    on(controls.zoomOut,'click',()=>zoom(.8));
    on(controls.clips,'click',()=>{
      const active=svg.toggleAttribute('data-clips');
      controls.clips.setAttribute('aria-pressed',String(active));
    });
    function resize() {
      if (camera && width===svg.clientWidth && height===svg.clientHeight) return;
      cancel();
      if (autoFit) fit(); else show();
    }
    const observer=new ResizeObserver(resize);
    observer.observe(svg);
    // Removing a project also retires its hit targets and history. Keep
    // the listeners and observer for the next project on this surface.
    function detach() {
      cancel();
      clearTimeout(timer);
      message('');
      session=data=result=selection=view=contacts=simulation=reading=camera=undefined;
      assignments=[];
      autoFit=true;
      svg.replaceChildren();
      refreshHistory(true);
    }
    function dispose() {
      if (mounted.get(svg)!==canvas) return;
      listeners.abort();
      observer.disconnect();
      detach();
      hint?.remove();
      mounted.delete(svg);
    }
    const canvas={svg,draw,select,mark,refresh,probes,fit,zoom,resize,refreshHistory,shortcut,locate,reveal:id=>frame(id),ensureVisible:id=>frame(id,true),cancel,detach,dispose,
      get dragging(){return !!gesture;}};
    mounted.set(svg,canvas);
    return canvas;
  }
  return {mount};
})();
