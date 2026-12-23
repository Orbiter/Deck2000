'use strict';

const DeckControls = (() => {
  // Snap the travel from the grab point, preserving any initial angle.
  function rotationSnap(degrees,inside,shift) {
    const step = shift ? 45 : inside ? 22.5 : 1;
    const delta = Math.sign(degrees)*Math.round(Math.abs(degrees)/step)*step;
    return {step,delta:delta || 0};
  }

  function translation(axes,dx,dy,axis,lock) {
    const [[a,b],[c,d]] = axes;
    const det = a*d-b*c;
    const delta = [0,0,0];
    if (axis != null) {
      const [x,y] = axes[axis];
      delta[axis] = (dx*x+dy*y)/(x*x+y*y);
    } else if (Math.abs(det) < .02*(a*a+c*c)) {
      // At the horizon the XY plane projects to a line. Keep depth fixed.
      delta[0] = dx*a/(a*a+c*c);
      delta[1] = dx*c/(a*a+c*c);
    } else {
      delta[0] = (dx*d-dy*c)/det;
      delta[1] = (dy*a-dx*b)/det;
    }
    if (lock) delta[Math.abs(delta[0]) > Math.abs(delta[1]) ? 1 : 0] = 0;
    // Undo perspective foreshortening along the drag, keeping the grabbed
    // position on the same axis or workplane throughout the gesture.
    const correction = 1-delta.reduce((sum,n,i) => sum+n*(axes[i][2] || 0),0);
    return correction > .05 ? delta.map(n => n/correction) : [0,0,0];
  }

  function pan(group,axes,dx,dy) {
    const squared = axes.reduce((sum,[x]) => sum+x*x,0);
    axes.forEach(([x,y],i) => {
      group.position.setComponent(i,group.position.getComponent(i)+(dx*x+dy*y)/squared);
    });
  }

  function attach(view,editor,{pick,change,redraw}) {
    const {canvas,panel,session} = view;
    const listeners = new AbortController();
    const on = (target,type,fn) => target.addEventListener(type,fn,{signal:listeners.signal,passive:false});
    const title = canvas.title, description = canvas.getAttribute('aria-description');
    session.setProbe = tool => {
      if (contacts.size) {
        contacts.clear();
        cancel();
      }
      session.probe = tool;
      canvas.title = tool ? 'Pick a point · Esc returns to editing' :
        'Shift-click to toggle selection · Drag a box to select · Delete to remove';
      canvas.setAttribute('aria-description',canvas.title + (tool ? ' · F frames the model' :
        ' · Arrow keys move the selection · F frames it'));
    };
    const contacts = new Map();
    const marquee = document.createElement('div');
    marquee.className = 'selection-box';
    marquee.hidden = true;
    panel.append(marquee);
    let drag;
    if (session.inspect) {
      canvas.title = 'Click to find a part · Right or Ctrl-drag to orbit · Middle or Shift + right drag to pan';
      canvas.setAttribute('aria-description',canvas.title + ' · Scroll or use + / − to zoom · F frames the part or model');
    } else session.setProbe(null);
    const axes = point => DeckNavigation.basis(view.projection,canvas.clientWidth,canvas.clientHeight,point);
    session.navigation = DeckNavigation.attach(view,change,focusSelection);

    function hitAt(x,y) {
      const rect = canvas.getBoundingClientRect();
      const u = 2*(x-rect.left)/rect.width-1, v = 1-2*(y-rect.top)/rect.height;
      const hit = pick(view,u,v);
      if (hit) {
        hit.point = new THREE.Vector3(u,v,hit.depth).applyMatrix4(view.projection.clone().invert());
      }
      return hit;
    }

    function depthScale(point) {
      if (!point) return 1;
      const m = view.projection.elements;
      return 1+(m[3]*point.x + m[7]*point.y + m[11]*point.z)/m[15];
    }

    function zoomAt(x,y,factor,dx=0,dy=0) {
      const rect = canvas.getBoundingClientRect();
      const old = view.state.zoom;
      const depth = depthScale(hitAt(x,y)?.point);
      change(view,0,0,factor);
      // Wheel events can outpace rendering. Convert both pixel distances
      // to the scale of the latest projection before applying the offset.
      const k = view.renderZoom/view.state.zoom, diff = k-view.renderZoom/old;
      pan(view.model.group,axes(),depth*((x-rect.left-rect.width/2)*diff+dx*k),
        depth*((y-rect.top-rect.height/2)*diff+dy*k));
    }

    function wheel(e) {
      e.preventDefault();
      if (!session.ready || !view.projection || contacts.size) return;
      const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      const delta = e.deltaY*units*(e.ctrlKey ? .01 : .002);
      zoomAt(e.clientX,e.clientY,Math.exp(Math.max(-.35,Math.min(.35,-delta))));
    }

    function focusSelection() {
      const box = new THREE.Box3();
      if (session.inspect && session.selected) {
        box.setFromObject(session.selected);
      } else if (session.moving?.length && !session.probe) {
        for (const {group} of session.moving) box.expandByObject(group);
      } else box.setFromObject(view.model.group);
      const center = box.getCenter(new THREE.Vector3());
      view.model.group.position.sub(center);
      box.translate(center.negate()).applyMatrix4(view.projection);
      const span = Math.max(box.max.x,box.max.y,-box.min.x,-box.min.y);
      if (Number.isFinite(span) && span > 0) change(view,0,0,.775/span);
    }

    // Test the projected geometry just once, when the rectangle is complete.
    // This also selects enclosed parts behind other parts in either renderer.
    function enclosed(bounds) {
      const rect = canvas.getBoundingClientRect();
      const inside = new Set(), outside = new Set();
      const vertex = new THREE.Vector3();
      view.model.group.updateMatrixWorld();
      for (const mesh of view.model.meshes) {
        const id = mesh.userData.instanceId;
        if (outside.has(id)) continue;
        const matrix = view.projection.clone().multiply(mesh.matrixWorld);
        const points = mesh.geometry.attributes.position;
        inside.add(id);
        for (let i=0; i<points.count; i++) {
          vertex.fromBufferAttribute(points,i).applyMatrix4(matrix);
          const x = rect.left+(1+vertex.x)*rect.width/2;
          const y = rect.top+(1-vertex.y)*rect.height/2;
          if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) {
            inside.delete(id);
            outside.add(id);
            break;
          }
        }
      }
      return [...inside];
    }

    function start(e) {
      const handle = e.target.closest('[data-axis],[data-turn]');
      if (session.probe && handle) return;
      if (!handle && e.target !== canvas && !e.target.closest('.station')) return;
      const orbit = e.button === 2 || (e.button === 0 && (e.ctrlKey || e.metaKey));
      const mode = e.button === 1 || (orbit && e.shiftKey) ? 'pan' : orbit ? 'orbit' :
        handle?.hasAttribute('data-turn') ? 'rotation' : 'position';
      const inspecting = session.inspect && mode === 'position' && e.target === canvas;
      if (!inspecting && (!session.ready || !view.projection)) return;
      if (handle && !editor.current()) return;
      if (mode === 'position' && (e.button !== 0 || e.target.closest('.station'))) return;
      e.preventDefault();
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
      contacts.set(e.pointerId,e);
      if (contacts.size > 1) return cancel();
      // Only a release without a drag or second contact identifies a part.
      if (inspecting) {
        drag = {mode:'inspect',x:e.clientX,y:e.clientY};
        return;
      }
      const rect = canvas.getBoundingClientRect();
      let click, hit, priorSelection;
      if (mode === 'position' && !handle) {
        hit = hitAt(e.clientX,e.clientY);
        const id = hit?.id;
        if (session.probe) {
          if (!hit) {
            drag = {mode:'orbit'};
            return;
          }
          const basis = axes(hit.point);
          const pixels = Math.hypot(...basis.map(([x])=>x));
          const action = session.probe.pick(id,hit.point.sub(view.model.group.position),e.shiftKey);
          drag = {mode:'probe',action,pixels,y:e.clientY};
          return;
        }
        if (!id) {
          drag = {mode:e.pointerType === 'touch' ? 'orbit' : 'box',x:e.clientX,y:e.clientY,toggle:e.shiftKey};
          return;
        }
        // Defer removing a member until release, so dragging any selected
        // object moves the entire selection, including Shift-constrained drags.
        if (editor.includes(id)) click = {id,toggle:e.shiftKey};
        else {
          // A second finger can turn a touch on a part into a camera gesture.
          if (e.pointerType === 'touch') priorSelection = editor.selection();
          editor.select([id],e.shiftKey);
        }
      }
      const axis = handle ? Number(handle.dataset.axis ?? handle.dataset.turn) : null;
      const point = hit?.point || (handle && session.selected ?
        session.selected.position.clone().add(view.model.group.position) : undefined);
      drag = {mode,axis,axes:axes(mode==='position' ? point : undefined),x:e.clientX,y:e.clientY,copy:e.altKey,click,priorSelection};
      if (mode === 'pan') drag.depth = depthScale(hitAt(e.clientX,e.clientY)?.point);
      if (mode === 'rotation' || mode === 'position') drag.start = mode==='rotation' ? editor.rotation() : editor.current().position;
      if (mode === 'rotation') {
        const origin = session.selected.position.clone().add(view.model.group.position).applyMatrix4(view.projection);
        drag.cx = rect.left+(1+origin.x)*rect.width/2;
        drag.cy = rect.top+(1-origin.y)*rect.height/2;
        drag.angle = Math.atan2(drag.y-drag.cy,drag.x-drag.cx);
        drag.travel = 0;
        drag.sign = Math.sign(view.projection.elements[axis*4+2]) || -1;
        showTurn(e.shiftKey);
      }
    }

    function showTurn(shift,inside=true) {
      const snap = rotationSnap(drag.sign*drag.travel*180/Math.PI,inside,shift);
      session.handles.turn(drag.axis,drag.angle,drag.sign,snap);
      return snap.delta;
    }

    function move(e,shift=e.shiftKey) {
      const prev = contacts.get(e.pointerId);
      if (!prev) return;
      contacts.set(e.pointerId,e);
      if (!session.ready || !view.projection) {
        if (drag && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) >= 3) cancel();
        return;
      }
      if (contacts.size === 2) {
        const other = [...contacts.values()].find(p => p.pointerId !== e.pointerId);
        const dist = p => Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
        if (dist(prev) > 0) zoomAt((prev.clientX+other.clientX)/2,(prev.clientY+other.clientY)/2,
          dist(e)/dist(prev),(e.clientX-prev.clientX)/2,(e.clientY-prev.clientY)/2);
        return;
      }
      if (!drag) return;
      if (drag.mode === 'inspect') {
        if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 3) return;
        drag.mode = 'orbit';
      }
      const {mode,axis,start,axes} = drag;
      const mx = e.clientX-prev.clientX, my = e.clientY-prev.clientY;
      if (mode === 'orbit') return change(view,mx*.012,my*.012);
      if (mode === 'pan') {
        pan(view.model.group,axes,mx*drag.depth,my*drag.depth);
        return redraw(view);
      }
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      if (mode === 'probe') {
        drag.action?.(-dy/drag.pixels);
        return;
      }
      if (!drag.value && Math.hypot(dx,dy) < 3) return;
      if (mode === 'box') {
        const rect = panel.getBoundingClientRect();
        marquee.hidden = false;
        Object.assign(marquee.style,{
          left:Math.min(drag.x,e.clientX)-rect.left+'px', top:Math.min(drag.y,e.clientY)-rect.top+'px',
          width:Math.abs(dx)+'px', height:Math.abs(dy)+'px'
        });
        return;
      }
      let value;
      if (mode === 'rotation') {
        const x = e.clientX-drag.cx, y = e.clientY-drag.cy;
        const distance = Math.hypot(x,y);
        // Ignore the singularity at the pivot and unwrap the ±π seam.
        if (distance >= 6) {
          const change = Math.atan2(y,x)-drag.angle-drag.travel;
          drag.travel += Math.atan2(Math.sin(change),Math.cos(change));
        }
        const delta = showTurn(shift,distance <= session.handles.radius);
        value = [...start];
        value[axis] = (start[axis]+delta)%360;
      } else {
        const fine = axis != null && e.shiftKey;
        const step = fine ? .1 : editor.step();
        const delta = translation(axes,dx,dy,axis,axis == null && e.shiftKey);
        value = start.map((n,i) => Number((n+Math.round(delta[i]/step)*step).toFixed(6)));
        value = editor.snap(value,axis,e.shiftKey || drag.copy);
      }
      // Keep the original visible during an Alt drag. The next stage update
      // replaces this temporary group, sharing its geometry with the source.
      for (const {instance,group} of session.moving) {
        if (instance.owner && (drag.copy || mode==='rotation') && !editor.internal(instance)) continue;
        if (drag.copy && !drag.value) {
          const original = group.clone();
          view.model.group.add(original);
          original.traverse(node => {
            if (node.isMesh) view.model.meshes.push(node);
            if (node.isLineSegments) view.model.edges.push(node);
          });
        }
        placeInstance(group,{...instance,...editor.project(instance,mode,value)});
      }
      drag.value = value;
      editor.preview(mode,value);
      redraw(view);
    }

    function cancel() {
      marquee.hidden = true;
      if (drag?.mode === 'probe') drag.action?.(0);
      if (drag?.mode === 'rotation') session.handles.turn();
      if (drag?.priorSelection) editor.select(drag.priorSelection);
      else if (drag?.value) editor.refresh();
      drag = null;
    }
    function finish(e) {
      if (!contacts.delete(e.pointerId)) return;
      if (e.type !== 'pointerup') return cancel();
      if (drag?.mode === 'inspect' && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 3) {
        const {clientX,clientY} = e;
        const select = () => session.inspect(hitAt(clientX,clientY)?.id);
        if (session.ready && view.projection) select();
        else session.pendingPick = select;
      }
      if (drag?.mode === 'rotation') session.handles.turn();
      if (drag?.mode === 'box') {
        editor.select(marquee.hidden ? [] : enclosed(marquee.getBoundingClientRect()),drag.toggle);
        marquee.hidden = true;
      } else if (drag?.value) editor.commit(drag.mode,drag.value,drag.copy);
      else if (drag?.click) editor.select([drag.click.id],drag.click.toggle);
      drag = null;
    }
    function keys(e) {
      if (session.probe && e.key === 'Escape') {
        e.preventDefault();
        session.probe.exit();
        return;
      }
      if (e.defaultPrevented || e.isComposing || e.target.matches('input,select,textarea,[contenteditable]')) return;
      if (e.key === 'Escape' && contacts.size) {
        e.preventDefault();
        cancel();
        return;
      }
      if (e.altKey || !session.ready || !view.projection) return;
      const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      const command = ctrl ? {a:'all',d:'duplicate',z:e.shiftKey?'redo':'undo',y:'redo'}[key] :
        {delete:'remove',backspace:'remove',escape:'clear',d:'drop',l:'align',r:'measure',c:'connected'}[key];
      const arrow = ['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].indexOf(e.key);
      const zoom = !ctrl && ['+','=','-'].includes(key);
      const focus = !ctrl && key === 'f';
      if (session.inspect && !zoom && !focus) return;
      if (!command && !zoom && !focus && (arrow < 0 || (ctrl && arrow < 2))) return;
      e.preventDefault();
      if (contacts.size) return;
      if (session.probe && !zoom && !focus) {
        if (command && command===session.probe.command && !e.repeat) session.probe.exit();
        if (arrow>=2) session.probe.nudge?.((arrow===3 ? 1 : -1)*(e.shiftKey ? 10 : 1));
        return;
      }
      if (command) {
        if (!e.repeat || command === 'undo' || command === 'redo') editor.command(command);
      } else if (focus) focusSelection();
      else if (zoom) change(view,0,0,key === '-' ? 1/1.15 : 1.15);
      else if (editor.current()) {
        const value = [...editor.current().position];
        const axis = ctrl ? 2 : arrow < 2 ? 0 : 1;
        const distance = (arrow%2 ? 1 : -1)*editor.step()*(e.shiftKey ? 10 : 1);
        value[axis] = Number((value[axis]+distance).toFixed(6));
        editor.commit('position',value,false);
      }
    }
    on(panel,'wheel',wheel);
    on(panel,'mousedown',e => { if (e.button === 1) e.preventDefault(); });
    on(panel,'pointerdown',start);
    on(canvas,'pointermove',move);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) on(canvas,type,finish);
    on(panel,'contextmenu',e => e.preventDefault());
    on(panel,'auxclick',e => e.preventDefault());
    on(panel.closest('article'),'keydown',keys);
    // Re-snap a stationary pointer as soon as Shift changes.
    for (const type of ['keydown','keyup']) on(window,type,e => {
      if (e.key !== 'Shift' || e.repeat || drag?.mode !== 'rotation') return;
      if (drag.value) move(contacts.values().next().value,e.shiftKey);
      else showTurn(e.shiftKey);
    });
    on(window,'blur',() => { contacts.clear(); cancel(); });
    return () => {
      listeners.abort();
      session.navigation.remove();
      marquee.remove();
      canvas.title = title;
      canvas.setAttribute('aria-description',description);
    };
  }
  return {attach,translation,rotationSnap};
})();
