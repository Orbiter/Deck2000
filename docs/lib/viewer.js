'use strict';

const DeckViewer = (() => {
  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  // A single WebGL context serves all the previews. Only visible cards need canvas buffers.
  const T = THREE;
  const selectionColor = '#00c6ba';
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const key = new T.DirectionalLight(0xfffaf2, 2.15);
  key.position.set(-2,-4,7);
  const rim = new T.DirectionalLight(0xf0f6ff, 1.65);
  rim.position.set(1,5,3);
  scene.add(key, rim, new T.HemisphereLight(0xffffff,0x8995ac,1.22));
  let renderer;
  // Geometry is immutable. Share the in-flight parse and the expensive edge
  // extraction, but keep transforms, tints and selection local to each copy.
  const sources = new Map(), outlines = new WeakMap();
  async function instanceFor({encoded,instance},blob) {
    const key = encoded?.key || encoded;
    let source = sources.get(key);
    if (!source) {
      const ready = (async () => {
        const data = blob || await DeckCatalog.unpack(encoded);
        return new T.OBJLoader().parse(await data.text());
      })();
      source = {ready,count:0};
      sources.set(key,source);
      ready.catch(() => sources.delete(key));
    }
    source.count++;
    const piece = meshFor((await source.ready).clone(),'obj',instance);
    piece.source = source;
    return piece;
  }

  // Match Three's 28° outlines on flat triangle lists. Weld at 0.0001 mm,
  // then key directed edges by vertex IDs instead of pairs of XYZ strings.
  // This avoids allocating a normal and long property names per edge.
  function outline(geometry) {
    const p = geometry.getAttribute('position'), n = p.count;
    if (geometry.index || p.itemSize !== 3 || n*n > Number.MAX_SAFE_INTEGER)
      return new T.EdgesGeometry(geometry,28);
    const vertices = new Map(), pending = new Map(), lines = [];
    const normals = new Float64Array(n);
    const threshold = Math.cos(28*Math.PI/180);
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    function id(v) {
      const key = Math.round(v.x*1e4)+','+Math.round(v.y*1e4)+','+Math.round(v.z*1e4);
      let index = vertices.get(key);
      if (index === undefined) {
        index = vertices.size;
        vertices.set(key,index);
      }
      return index;
    }
    function emit(i) {
      const j = i%3===2 ? i-2 : i+1;
      lines.push(p.getX(i),p.getY(i),p.getZ(i),p.getX(j),p.getY(j),p.getZ(j));
    }
    function edge(from,to,i) {
      const back = to*n+from, other = pending.get(back);
      if (other >= 0) {
        const k = other-other%3;
        if (c.x*normals[k]+c.y*normals[k+1]+c.z*normals[k+2] <= threshold) emit(i);
        pending.set(back,-1);
      } else if (!pending.has(from*n+to)) pending.set(from*n+to,i);
    }
    for (let i=0;i<n;i+=3) {
      const x = id(a.fromBufferAttribute(p,i));
      const y = id(b.fromBufferAttribute(p,i+1));
      const z = id(c.fromBufferAttribute(p,i+2));
      if (x===y || y===z || z===x) continue;
      c.sub(b).cross(a.sub(b)).normalize().toArray(normals,i);
      edge(x,y,i);
      edge(y,z,i+1);
      edge(z,x,i+2);
    }
    for (const i of pending.values()) if (i>=0) emit(i);
    return new T.EdgesGeometry().setAttribute('position',new p.constructor(new Float32Array(lines),3));
  }

  function meshFor(model, format, instance, preview = {}) {
    const obj = format === 'obj';
    const metal = instance?.fastener;
    const {group, size} = preparePart(model, instance);
    const material = new T.MeshStandardMaterial({
      color:instance ? (instance.color || instance.defaultColor || '#566473') : 0xffb608,
      metalness:metal ? .4 : .24, roughness:metal ? .32 : .53, side:T.DoubleSide,
      polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1
    });
    const edgeMaterial = new T.LineBasicMaterial({color:instance ? 0x21364a : obj ? 0xd7e3ef : 0xffef94, transparent:true, opacity:metal ? .12 : instance ? .68 : obj ? .32 : .48});
    const meshes = [];
    model.traverse(child => {
      if (!child.isMesh) return;
      if (!outlines.has(child.geometry)) {
        child.geometry.computeVertexNormals();
        outlines.set(child.geometry,outline(child.geometry));
      }
      child.material = material;
      // Uniform OBJ vertex colors per object also work in the canvas renderer.
      const tint = child.geometry.getAttribute('color');
      if (instance && tint && tint.array.every((v,i) => v === tint.array[i % 3])) {
        child.material = material.clone();
        child.userData.tint = new T.Color().fromBufferAttribute(tint,0);
        if (!instance.color) child.material.color.copy(child.userData.tint);
      }
      // Painted face groups share the same vertices as the rest of the print.
      const finish = /^finish_([0-9a-f]{6})$/i.exec(child.name);
      if ((instance || preview.showFinish) && finish) {
        child.material = material.clone();
        child.userData.tint = new T.Color('#'+finish[1]);
        if (!instance?.color) child.material.color.copy(child.userData.tint);
      }
      // Only the named sheet is translucent. Keep the outline selectable.
      if (instance && child.name === 'clear_sheet') {
        child.material = child.material.clone();
        Object.assign(child.material,{side:T.FrontSide,transparent:true,opacity:.16,depthWrite:false});
      }
      meshes.push(child);
    });
    if (!meshes.length) throw Error('No faces found');
    const edges = meshes.map(mesh => {
      const lines = new T.LineSegments(outlines.get(mesh.geometry), edgeMaterial);
      mesh.add(lines);
      return lines;
    });
    if (instance?.helper === 'electronics_esp32_2432s028r' && instance.id === 'head-screen') {
      group.userData.screen = pipScreen(group,meshes);
      group.userData.screen('sweet');
    }
    if (instance) {
      for (const mesh of meshes) mesh.userData.instanceId = instance.id;
      return {group, edges, meshes};
    }
    // Thumbnail orientation only. Assembly instances keep the source axes.
    const tolerance = .005;
    if (preview.previewRotation) {
      placeInstance(group,{id:'preview', rotation:preview.previewRotation, position:[0,0,0]});
    } else if (size.z > Math.min(size.x,size.y) + tolerance) {
      if (size.x + tolerance < size.y) group.rotation.y = Math.PI/2;
      else group.rotation.x = -Math.PI/2;
    }
    const extent = new T.Box3().setFromObject(group).getSize(new T.Vector3());
    const longY = extent.y + tolerance >= extent.x;
    const initial = preview.initial || {angle:longY ? -.59 : -Math.PI/2-.59, elevation:.59, zoom:1};
    return {group, extent, initial, material, edges, meshes, layered:preview.showFinish};
  }

  function axes(view) {
    const colors = isDark() ? ['#ff8279','#57da9f','#70b8ff'] : ['#d34844','#299565','#357ad3'];
    const matrix = camera.matrixWorldInverse.elements;
    const origin = '<circle r="2.7" fill="var(--muted)" stroke="none"/>';
    view.axes.innerHTML = ['X','Y','Z'].map((axis,i) => {
      const unit = new T.Vector3().setComponent(i,1).applyQuaternion(view.model.group.quaternion);
      const x = unit.x*matrix[0]+unit.y*matrix[4]+unit.z*matrix[8];
      const y = -unit.x*matrix[1]-unit.y*matrix[5]-unit.z*matrix[9];
      return '<g stroke="'+colors[i]+'" fill="'+colors[i]+'"><path d="M0 0 L'+(x*21)+' '+(y*21)+'"/><text x="'+(x*29)+'" y="'+(y*29)+'">'+axis+'</text></g>';
    }).join('') + origin;
  }

  function render(view) {
    const {canvas, model, state} = view;
    if (!model || !view.visible || !canvas.clientWidth || (model.image && !model.image.naturalWidth)) return;
    const ratio = Math.min(2.5, Math.max(1.5, devicePixelRatio));
    const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio);
    const {extent, initial, group, material, edges} = model;
    const {angle, elevation, zoom} = state;
    const wide = Math.max(extent.x,extent.y), short = Math.min(extent.x,extent.y);
    const projectedWidth = wide*Math.cos(.59) + short*Math.sin(.59);
    const projectedHeight = (wide*Math.sin(.59) + short*Math.cos(.59))*Math.sin(initial.elevation) + extent.z*Math.cos(initial.elevation);
    const scale = Math.min(w*.76/projectedWidth,h*.74/projectedHeight)*zoom;
    const distance = 2*extent.length();
    // Keep the requested scale at the orbit center in every view.
    camera.aspect = w/h;
    camera.fov = 360/Math.PI*Math.atan(h/(2*scale*distance));
    const x = Math.cos(angle), y = Math.sin(angle), z = Math.sin(elevation), r = Math.cos(elevation);
    camera.position.set(x*r,y*r,z).multiplyScalar(distance);
    // Keep an unambiguous screen up direction in the exact top and bottom views.
    camera.up.set(-x*z,-y*z,r);
    // Scale the near plane with the orbit to preserve thin surface details.
    camera.near = distance*.05;
    camera.far = 2*distance;
    camera.updateProjectionMatrix();
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    if (view.session?.ready) {
      view.projection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
      view.renderZoom = zoom;
      view.session.navigation.render(camera.matrixWorldInverse.elements);
      view.session.handles?.render(view.session.probe ? null : view.session.selected?.position, group.position, view.projection);
      // The detail view can show a saved preview while its meshes load.
      view.session.pendingPick?.();
    }
    axes(view);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,w,h);
    if (model.image) {
      // The reference is square. Match the live camera's scale even on
      // very wide cards, keeping the transparent background and axes.
      const size = Math.min(w*.76/projectedWidth,h*.74/projectedHeight) /
        Math.min(.76/projectedWidth,.74/projectedHeight);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(model.image,(w-size)/2,(h-size)/2,size,size);
      return;
    }
    if (renderer === undefined) {
      try { renderer = new T.WebGLRenderer({antialias:true, alpha:true}); }
      catch { renderer = null; }
    }
    if (!renderer) {
      paintTriangles(view, ctx);
      view.session?.probe?.draw(ctx,view.projection,group.position,ratio);
      return;
    }
    if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w,h,false);
    if (material && view.format === 'obj') material.color.setHex(isDark() ? 0xb6c8df : 0x535e6c);
    for (const mesh of model.meshes) mesh.material.wireframe = view.wire;
    const darkEditor = view.session && isDark();
    for (const edge of edges) {
      edge.visible = !view.wire;
      if (view.session?.transparent) {
        const faded = view.session.transparent.has(edge.parent.userData.instanceId);
        edge.material.color.setHex(faded && darkEditor ? 0xb9cddd : 0x21364a);
      }
    }
    // Front fill keeps the chick's visor and fine facial details readable.
    key.intensity = view.file?.json?.id === 'chick' ? 3.65 : 2.15;
    scene.add(group);
    renderer.render(scene,camera);
    scene.remove(group);
    ctx.drawImage(renderer.domElement,0,0);
    view.session?.probe?.draw(ctx,view.projection,group.position,ratio);
  }

  // A depth buffer prevents long triangles on one object from covering closer
  // objects in a multi-mesh assembly when WebGL is unavailable.
  function softwareSurface(ctx) {
    const {width:w, height:h} = ctx.canvas;
    const image = ctx.createImageData(w,h);
    const pixels = image.data;
    const depth = new Float32Array(w*h).fill(Infinity);
    function draw([a,b,c], color, intensity, opacity) {
      for (const point of [a,b,c]) {
        point.x = (1 + point.x) * w/2 - .5;
        point.y = (1 - point.y) * h/2 - .5;
      }
      const bx = b.x-a.x, by = b.y-a.y, cx = c.x-a.x, cy = c.y-a.y;
      const det = bx*cy - cx*by;
      if (Math.abs(det) < 1e-8) return;
      const left = Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));
      const right = Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)));
      const top = Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)));
      const bottom = Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)));
      const [r,g,blue] = color.map(channel => channel*intensity);
      for (let y=top; y<=bottom; y++) {
        for (let x=left; x<=right; x++) {
          const u = ((x-a.x)*cy - (y-a.y)*cx)/det;
          const v = ((y-a.y)*bx - (x-a.x)*by)/det;
          if (u<0 || v<0 || u+v>1) continue;
          const i = y*w+x, z = a.z + u*(b.z-a.z) + v*(c.z-a.z);
          if (z >= depth[i]) continue;
          if (opacity < 1) {
            const under = (1-opacity)*pixels[4*i+3]/255;
            const alpha = opacity+under;
            pixels[4*i] = (r*opacity+pixels[4*i]*under)/alpha;
            pixels[4*i+1] = (g*opacity+pixels[4*i+1]*under)/alpha;
            pixels[4*i+2] = (blue*opacity+pixels[4*i+2]*under)/alpha;
            pixels[4*i+3] = 255*alpha;
            continue;
          }
          depth[i] = z;
          pixels[4*i] = r;
          pixels[4*i+1] = g;
          pixels[4*i+2] = blue;
          pixels[4*i+3] = 255;
        }
      }
    }
    return {draw, finish:() => ctx.putImageData(image,0,0)};
  }

  // A software preview keeps the catalog usable on systems without WebGL 2.
  function paintTriangles(view, ctx) {
    const {model} = view;
    const {width:w, height:h} = ctx.canvas;
    const surface = model.layered && !view.wire ? softwareSurface(ctx) : null;
    const triangles = [];
    const baseColor = view.format === 'stl' ? [255,183,12] : isDark() ? [170,188,210] : [78,89,102];
    const light = new T.Vector3(-.2,-.55,1).normalize();
    const highlight = model.fastener && camera.position.clone().normalize().add(light).normalize();
    const normal = new T.Vector3(), edge = new T.Vector3();
    view.model.group.updateMatrixWorld();
    // Opaque faces fill the depth buffer first. Blend the remaining triangles
    // back to front without letting a transparent wall hide another layer.
    for (const mesh of model.meshes) {
      if (!mesh.visible || !mesh.parent.visible || mesh.parent.parent?.visible === false) continue;
      const color = model.layered ? mesh.material.color.getHexString().match(/../g).map(v => parseInt(v,16)) : baseColor;
      const points = mesh.geometry.attributes.position;
      for (let i=0; i<points.count; i+=3) {
        const p = [i,i+1,i+2].map(j => new T.Vector3().fromBufferAttribute(points,j).applyMatrix4(mesh.matrixWorld));
        normal.subVectors(p[1],p[0]).cross(edge.subVectors(p[2],p[0])).normalize();
        if (!view.wire && normal.dot(camera.position) < normal.dot(p[0])) continue;
        const diffuse = Math.max(0,light.dot(normal));
        const intensity = highlight ? .42 + .69*diffuse + .38*Math.max(0,highlight.dot(normal))**24 :
          .65 + diffuse*(model.layered ? .42 : .65);
        for (const v of p) v.project(camera);
        const opacity = mesh.material.opacity;
        if (surface && opacity === 1) surface.draw(p,color,intensity,opacity);
        else triangles.push({p, color, depth:p[0].z+p[1].z+p[2].z, intensity, opacity});
      }
    }
    triangles.sort((a,b) => b.depth-a.depth);
    for (const {p,intensity,color,opacity} of triangles) {
      if (surface) {
        surface.draw(p,color,intensity,opacity);
        continue;
      }
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      for (const v of p) ctx.lineTo((v.x+1)*w/2,(1-v.y)*h/2);
      ctx.closePath();
      ctx.strokeStyle = ctx.fillStyle = 'rgb('+color.map(c => Math.min(255,Math.round(c*intensity))).join(',')+')';
      if (!view.wire) ctx.fill();
      ctx.stroke();
    }
    if (surface) surface.finish();
    else ctx.globalAlpha = 1;
  }

  function redraw(view) {
    if (view.pending) return;
    view.pending = requestAnimationFrame(() => { view.pending = 0; render(view); });
  }
  function change(view, dx=0, dy=0, factor=1) {
    if (!view.state) return;
    activate(view);
    const state = view.state;
    state.angle -= dx;
    state.elevation = Math.max(-Math.PI/2,Math.min(Math.PI/2,state.elevation+dy));
    state.zoom = Math.max(.25,Math.min(view.session ? 1000 : 8,state.zoom*factor));
    redraw(view);
  }
  function controls(view) {
    const {panel,canvas} = view;
    function showNavigationHelp() {
      // Cards move between the grid, detail dialog and editor. Check the
      // active controls each time, even when the canvas is reused.
      const mode = view.session ? (view.session.inspect ? 'model' : 'editor') :
        panel.closest('.expanded') ? 'object' : 'grid';
      const help = document.getElementById('navigation-help');
      for (const entry of help.querySelectorAll('[data-views]')) {
        entry.hidden = !entry.dataset.views.split(' ').includes(mode);
      }
      help.showModal();
      help.scrollTop = 0;
    }
    panel.querySelector('.navigation-info').onclick = showNavigationHelp;
    const pointers = new Map();
    const distance = () => {
      const [a,b] = pointers.values();
      return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    };
    canvas.onpointerdown = e => {
      if (view.session) return;
      if (e.pointerType === 'mouse') activate(view);
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,e);
    };
    canvas.onpointermove = e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const before = pointers.size === 2 ? distance() : 0;
      pointers.set(e.pointerId,e);
      if (before) change(view,0,0,distance()/before);
      else change(view,(e.clientX-prev.clientX)*.012,(e.clientY-prev.clientY)*.012);
    };
    canvas.onlostpointercapture = e => pointers.delete(e.pointerId);
    canvas.addEventListener('wheel', e => {
      if (view.session) return;
      if (document.activeElement !== canvas && !e.ctrlKey && !panel.closest('.expanded')) return;
      e.preventDefault();
      change(view,0,0,Math.exp(-Math.sign(e.deltaY)*Math.min(.2,Math.abs(e.deltaY)*.002)));
    }, {passive:false});
    canvas.onkeydown = e => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        return showNavigationHelp();
      }
      if (view.session) return;
      const keys = {ArrowUp:[0,-.12],ArrowDown:[0,.12],ArrowLeft:[-.12],ArrowRight:[.12],'+':[0,0,1.15],'-':[0,0,1/1.15]};
      if (!Object.hasOwn(keys,e.key)) return;
      e.preventDefault();
      change(view,...keys[e.key]);
    };
    const wire = panel.querySelector('.wire');
    wire.onclick = () => {
      activate(view);
      view.wire = !view.wire;
      wire.setAttribute('aria-pressed',view.wire);
      redraw(view);
    };
    canvas.ondblclick = () => { if (!view.session || view.session.inspect) reset(); };
    panel.querySelector('.reset').onclick = reset;
    function reset() {
      if (!view.model) return;
      view.resetDiscs?.();
      if (view.model.layered && view.file.layers) fit(view.model);
      view.state = {...view.model.initial};
      change(view);
    }
  }


  async function build(file, format, onComment) {
    if (!file.layers) {
      const data = format === 'obj' ? await file.blob.text() : await file.blob.arrayBuffer();
      if (file.editable) onComment(file, data);
      const mesh = format === 'obj' ? new T.OBJLoader().parse(data) : new T.Mesh(new T.STLLoader().parse(data));
      return meshFor(mesh, format, undefined, file);
    }
    const pieces = await Promise.all(file.layers.map(layer =>
      instanceFor(layer,layer.encoded === file.encoded ? file.blob : undefined)));
    const model = assemble(pieces);
    if (file.layers.length === 1 && file.layers[0].instance.fastener) {
      model.fastener = true;
      model.initial.zoom = 1.28;
    }
    if (file.json?.id === 'chick') {
      model.initial = {angle:-1.30,elevation:.12,zoom:1.16};
    }
    if (file.json?.id === 'feetech-st3215') model.initial = {angle:1.04,elevation:.34,zoom:1.19};
    if (file.json?.id === 'rds3218') model.initial = {angle:.23,elevation:.24,zoom:1.13};
    if (file.json?.id === 'robot-duo') model.initial = {angle:-.81,elevation:.32,zoom:1.13};
    if (file.json?.id === 'robot-stride') model.initial = {angle:-.88,elevation:.32,zoom:1.26};
    if (file.cover?.rat) model.initial = {angle:-1.19, elevation:.59, zoom:1.13};
    return model;
  }

  function fit(model) {
    model.group.position.set(0,0,0);
    const box = new T.Box3().setFromObject(model.group);
    model.group.position.sub(box.getCenter(new T.Vector3()));
    model.extent = box.getSize(new T.Vector3());
  }

  function assemble(pieces) {
    const group = new T.Group(), edges = [], meshes = [];
    for (const piece of pieces) {
      group.add(piece.group);
      meshes.push(...piece.meshes);
      edges.push(...piece.edges);
    }
    const model = {group, edges, meshes, layered:true};
    fit(model);
    const {extent} = model;
    let initial = {angle:-1.2,elevation:1.05,zoom:1.12};
    if (pieces.length > 1) {
      // Shallow panels are most useful with their front face in view.
      if (extent.z < .24*Math.min(extent.x,extent.y)) {
        initial = {angle:-1.27,elevation:1.09,zoom:1.1};
      } else initial = extent.z < extent.x * .6 ?
        {angle:-1.15,elevation:.42,zoom:1.16} : {angle:-1.17,elevation:.78,zoom:1.1};
    }
    model.initial = initial;
    return model;
  }

  // Testing the triangle depth works in both renderers
  // and lets the user reach parts through holes in the front mesh.
  function pick(view,x,y) {
    let hit, depth = Infinity, through = false;
    const bounds = new T.Box3();
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    view.model.group.updateMatrixWorld();
    for (const mesh of view.model.meshes) {
      if (!mesh.visible || !mesh.parent.visible || mesh.parent.parent?.visible === false) continue;
      // Prefer a solid part behind a faded cover. If every hit is faded,
      // keep the nearest one selectable, including in the all-parts view.
      const faded = view.session.transparent?.has(mesh.userData.instanceId);
      if (hit && !through && faded) continue;
      const matrix = view.projection.clone().multiply(mesh.matrixWorld);
      // Zoom at the pointer also picks on every wheel event. Skip whole
      // components outside the pointer before testing individual triangles.
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
      if (x < bounds.min.x || x > bounds.max.x || y < bounds.min.y || y > bounds.max.y) continue;
      const points = mesh.geometry.attributes.position;
      for (let i=0; i<points.count; i+=3) {
        a.fromBufferAttribute(points,i).applyMatrix4(matrix);
        b.fromBufferAttribute(points,i+1).applyMatrix4(matrix).sub(a);
        c.fromBufferAttribute(points,i+2).applyMatrix4(matrix).sub(a);
        const det = b.x*c.y - c.x*b.y;
        if (Math.abs(det)<1e-12) continue;
        const u = ((x-a.x)*c.y - (y-a.y)*c.x)/det;
        const v = ((y-a.y)*b.x - (x-a.x)*b.y)/det;
        if (u<0 || v<0 || u+v>1) continue;
        const z = a.z + u*b.z + v*c.z;
        if ((through && !faded) || z < depth || (z === depth && mesh.userData.instanceId === view.session.selected?.name)) {
          through = faded;
          depth = z;
          hit = mesh.userData.instanceId;
        }
      }
    }
    return hit && {id:hit,depth};
  }

  // Use the live assembly and the editor's camera without opening a draft.
  function inspect(view,highlight) {
    // One instance can have several finishes, or reuse a material across
    // meshes. Remember each original color once, including OBJ tints.
    const colors = new Map();
    const session = view.session = {
      get ready() { return !!view.model?.meshes; },
      inspect(id) {
        session.pendingPick = null;
        for (const [material,color] of colors) material.color.copy(color);
        colors.clear();
        session.selected = id && view.model.group.children.find(group => group.name === id);
        session.selected?.traverse(node => {
          if (!node.isMesh || colors.has(node.material)) return;
          colors.set(node.material,node.material.color.clone());
          node.material.color.set(selectionColor);
        });
        redraw(view);
        highlight(id);
      }
    };
    const detach = DeckControls.attach(view,null,{pick,change,redraw});
    return () => {
      detach();
      session.inspect();
      view.session = view.projection = null;
    };
  }

  // The draft owns its meshes. Reuse them across selections and transforms,
  // and keep the preview center fixed until the user resets the camera.
  function startSession(view,editor) {
    const cache = new Map();
    const session = {revision:0,handles:moveHandles(view.panel),transparent:editor.transparent};
    view.session = session;
    const detach = DeckControls.attach(view,editor,{pick,change,redraw});
    const previousState = view.state && {...view.state};
    function release({promise,encoded}) {
      promise.then(piece => {
        const last = --piece.source.count === 0;
        if (last) sources.delete(encoded.key || encoded);
        for (const node of [...piece.edges,...piece.meshes]) {
          if (last || (node.isMesh && !outlines.has(node.geometry))) node.geometry.dispose();
          node.material.dispose();
        }
      }, () => {});
    }
    function getPiece({encoded,instance}) {
      const cached = cache.get(instance.id);
      if (cached && cached.encoded === encoded) return cached.promise;
      if (cached) release(cached);
      const promise = instanceFor({encoded,instance});
      cache.set(instance.id,{encoded,promise});
      return promise;
    }
    function fade(piece,owner) {
      const active = session.transparent.has(owner);
      if (active === !!piece.originalMaterials) return;
      // Materials belong to one instance, but several meshes can share one.
      // Preserve the original sheet opacity, sidedness and outline settings.
      if (active) {
        piece.originalMaterials = new Map();
        for (const node of [...piece.meshes,...piece.edges]) {
          const m = node.material;
          if (piece.originalMaterials.has(m)) continue;
          const {opacity,transparent,depthWrite,side} = m;
          piece.originalMaterials.set(m,{opacity,transparent,depthWrite,side});
          m.transparent = true;
          m.depthWrite = false;
          m.opacity = opacity * (node.isMesh ? .24 : .22);
          if (node.isMesh) m.side = T.FrontSide;
          m.needsUpdate = true;
        }
      } else {
        for (const [material,original] of piece.originalMaterials) {
          Object.assign(material,original);
          material.needsUpdate = true;
        }
        delete piece.originalMaterials;
      }
    }
    return {
      updateTransparency() {
        for (const {piece,instance} of session.bodies || []) fade(piece,instance.owner || instance.id);
        redraw(view);
      },
      guide(...args) { session.handles.guide(...args); redraw(view); },
      bounds(selected,connections) {
        return DeckLayout.bounds(session.bodies,selected,connections,view.model.group.position);
      },
      probe(tool) {
        session.setProbe(tool);
        if (tool) session.handles.guide([]);
        redraw(view);
      },
      pose(apply) {
        for (const {instance,piece} of session.bodies || []) {
          placeInstance(piece.group,instance);
          const color = apply(instance,piece.group);
          for (const mesh of piece.meshes) mesh.material.color.set(color);
        }
        redraw(view);
      },
      async update(layers, selected) {
        const revision = ++session.revision;
        const pieces = await Promise.all(layers.map(getPiece));
        if (session !== view.session || revision !== session.revision) return;
        const active = new Set(layers.map(layer => layer.instance.id));
        for (const [id,entry] of cache) {
          if (active.has(id)) continue;
          cache.delete(id);
          release(entry);
        }
        const model = session.ready ? view.model : assemble(pieces);
        model.group.clear();
        model.meshes = [];
        model.edges = [];
        session.selected = null;
        session.moving = [];
        session.bodies = [];
        pieces.forEach((piece,index) => {
          const {instance} = layers[index];
          session.bodies.push({piece,instance});
          placeInstance(piece.group,instance);
          if (instance.id === selected.at(-1)) session.selected = piece.group;
          const owner = instance.owner || instance.id;
          fade(piece,owner);
          const highlighted = selected.includes(owner);
          if (highlighted) session.moving.push({instance,group:piece.group});
          for (const mesh of piece.meshes) {
            mesh.userData.instanceId = owner;
            mesh.material.color.set(highlighted ? selectionColor : instance.color || mesh.userData.tint || '#566473');
          }
          model.group.add(piece.group);
          model.meshes.push(...piece.meshes);
          model.edges.push(...piece.edges);
        });
        view.model = model;
        view.state ??= {...model.initial};
        session.ready = true;
        session.probe?.paint?.();
        redraw(view);
        return true;
      },
      close() {
        detach();
        session.handles.remove();
        view.session = null;
        view.model = null;
        view.state = previousState;
        view.projection = null;
        load(view);
        cache.forEach(release);
      }
    };
  }

  const views = new WeakMap();
  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const view = views.get(target);
      if (view.visible) redraw(view);
    }
  });
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const view = views.get(entry.target);
      view.visible = entry.isIntersecting;
      if (view.visible) load(view);
      else view.canvas.width = view.canvas.height = 1;
    }
  },{rootMargin:'450px 0px'});

  // Only preview nodes move. The draft, model JSON and cached source meshes
  // always use assembled placements. Take a fresh baseline on each mode change.
  function assemblyControls(view,tools,animation) {
    const lid = tools.querySelector('.lid-toggle');
    const explode = tools.querySelector('.explode-toggle');
    const play = tools.querySelector('.motion-toggle');
    const spacing = tools.querySelector('label');
    const slider = spacing.querySelector('input');
    const openLabel = lid?.textContent;
    let active, pose, frame, phase = 0, request = 0;
    function pressed(button) {
      active = button;
      if (lid) {
        lid.setAttribute('aria-pressed',active === lid);
        lid.textContent = active === lid ? 'Close ' + view.file.cover.label : openLabel;
      }
      if (play) {
        play.setAttribute('aria-pressed',active === play);
        play.textContent = active === play ? 'Stop' : animation.label;
      }
      explode.setAttribute('aria-pressed',active === explode);
      explode.textContent = active === explode ? 'Assemble' : 'Explode';
      spacing.hidden = active !== explode;
    }
    function apply(amount) {
      phase = amount;
      pose(amount);
      fit(view.model);
      if (active === explode) slider.value = Math.round(100*amount);
      redraw(view);
    }
    function reset() {
      request++;
      cancelAnimationFrame(frame);
      if (pose) apply(0);
      pose = null;
      pressed(null);
    }
    function movement(button) {
      const {model,file} = view;
      if (button === lid && file.cover.rat) return ratPreviewMotion(model,file);
      const offsets = button === explode ? explodedOffsets(model,file) : coverOffsets(file);
      const nodes = model.group.children;
      const home = nodes.map(node=>node.position.clone());
      // Side screws must clear the tabs before lifting the deck. Park them
      // outside the frame until the deck is fully seated again.
      const withdraw = button === lid && file.cover.withdraw;
      if (withdraw) nodes.forEach((node,i) => {
        if (node.name.endsWith('/screw') && offsets[i].lengthSq())
          offsets[i].set(0,0,-withdraw).applyQuaternion(node.quaternion);
      });
      // Reveal rear covers and shallow stacks from the default camera.
      // As soon as the user orbits, leave their direction alone.
      const {angle,elevation} = model.initial;
      const yaw = button === lid ? (file.cover.angle ?? angle)-angle : 0;
      const tilt = button === explode ? Math.min(.61,Math.max(.4,elevation))-elevation : 0;
      let lastAngle = angle, lastElevation = elevation;
      let follow = true;
      return amount => {
        const travel = withdraw ? Math.max(0,(amount-.25)/.75) : amount;
        nodes.forEach((node,i) => {
          const progress = withdraw && node.name.endsWith('/screw') ? Math.min(1,4*amount) : travel;
          node.position.copy(home[i]).addScaledVector(offsets[i],progress);
        });
        if (view.state.angle !== lastAngle || view.state.elevation !== lastElevation) follow = false;
        if (follow) {
          view.state.angle = lastAngle = angle+yaw*amount;
          view.state.elevation = lastElevation = elevation+tilt*amount;
        }
      };
    }
    function coverOffsets(file) {
      const {parts,travel} = file.cover;
      const moving = new Set(parts);
      // A joint's insert stays in its seat even when the screw moves away.
      const seats = new Map((file.json.mechanics?.joints || []).map(j=>[j.id+'/insert',j.seat.instance]));
      return file.layers.map(({instance}) => {
        const owner = seats.get(instance.id) || instance.owner || instance.id;
        return moving.has(owner) ? new T.Vector3(...travel) : new T.Vector3();
      });
    }
    async function toggle(button) {
      const ticket = ++request;
      if (!view.model?.meshes) await load(view,true);
      if (ticket !== request || !view.model?.meshes || view.assembly || view.session?.handles) return;
      const closing = active === button;
      cancelAnimationFrame(frame);
      if (button === play) {
        reset();
        if (closing) return;
        const {motion,period,ramp} = animation;
        const step = motion(view.model);
        const start = performance.now();
        // Keep the frame fixed throughout the cycle. Only refit on reset.
        pose = () => step(0,0);
        pressed(play);
        function tick(now) {
          const elapsed = Math.max(0,now-start);
          step(elapsed/period,ramp ? Math.min(1,elapsed/ramp) : 1);
          redraw(view);
          frame = requestAnimationFrame(tick);
        }
        tick(start);
        return;
      }
      if (!closing) {
        reset();
        view.resetPip?.();
        pose = movement(button);
        view.state.zoom = view.model.initial.zoom;
        pressed(button);
      } else pressed(null);
      const from = phase, target = closing ? 0 : 1;
      const start = performance.now();
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 :
        (button === lid && view.file.cover.rat ? 1550 : 720)*Math.abs(target-from);
      function animate(now) {
        const t = duration ? Math.min(1,Math.max(0,now-start)/duration) : 1;
        apply(from+(target-from)*t*t*(3-2*t));
        if (t < 1) frame = requestAnimationFrame(animate);
        else if (closing) pose = null;
      }
      animate(start);
    }
    slider.oninput = () => {
      cancelAnimationFrame(frame);
      apply(slider.valueAsNumber/100);
    };
    for (const button of [explode,lid,play]) if (button) button.onclick = () => toggle(button);
    return reset;
  }

  function showMount(view, mode) {
    view.resetAssembly?.();
    view.session?.inspect?.();
    const {panel,drive,walls} = view;
    const active = !!mode;
    const slider = panel.querySelector('.drive-spacing');
    if (active) {
      view.assembly ??= {model:view.model,state:view.state};
      view.model = ratDrivePreview(view.file,view.assembly.model,assemble,fit,mode === walls);
      view.state = {...view.model.initial};
      const range = slider.querySelector('input');
      range.setAttribute('aria-label',mode === walls ? 'Separate walls and screws' : 'Separate motor mounting parts');
      range.value = 100;
      range.oninput = () => {
        view.model.separate(range.valueAsNumber/100);
        redraw(view);
      };
      range.oninput();
    } else {
      Object.assign(view,view.assembly);
      view.assembly = null;
      slider.querySelector('input').oninput = null;
    }
    for (const [button,label] of [[drive,'Motor mount'],[walls,'Wall screws']]) {
      button.textContent = button === mode ? 'Full model' : label;
      button.setAttribute('aria-pressed',button === mode);
    }
    panel.querySelector('.assembly-views').hidden = active;
    slider.hidden = !active;
    redraw(view);
  }

  // A grid card needs the initial pose only. Keep the same canvas and
  // camera when it becomes interactive, including inputs during the load.
  function showPreview(view,file) {
    if (view.model?.image) return redraw(view);
    const {initial,extent,image:src} = file.preview;
    const image = new Image();
    const model = {initial,extent:new T.Vector3(...extent),group:new T.Group(),image};
    view.model = model;
    view.state = {...initial};
    image.onload = () => { if (view.model === model) redraw(view); };
    image.onerror = () => { if (view.model === model) activate(view); };
    image.src = src;
  }

  function activate(view) {
    if (view.model?.image && !view.file.loading && (!view.session || view.session.inspect)) load(view,true);
  }

  // Only the standalone preview changes. The kit download and editor keep both discs.
  function discControls(view) {
    const {model,panel,file} = view;
    const buttons = panel.closest('article')?.querySelector('.disc-controls');
    if (!buttons) return;
    const flip = buttons.querySelector('.flip-servo'), hide = buttons.querySelector('.hide-discs');
    const body = model.group.children[0], front = body.quaternion.clone();
    const discs = model.meshes.filter(mesh=>file.discs.includes(mesh.name));
    let rear = false;
    function show(back,visible) {
      rear = back;
      body.quaternion.copy(front);
      if (rear) body.rotateX(Math.PI);
      for (const mesh of discs) mesh.visible = visible;
      flip.textContent = rear ? 'Show front' : 'Show rear';
      hide.textContent = visible ? 'Hide discs' : 'Show discs';
      redraw(view);
    }
    flip.disabled = hide.disabled = false;
    flip.onclick = () => {
      view.state = {...model.initial};
      show(!rear,discs[0].visible);
    };
    hide.onclick = () => show(rear,!discs[0].visible);
    return () => show(false,true);
  }

  async function load(view,live=false) {
    const {file, format, panel} = view;
    if (!file) return;
    try {
      if (file.preview && !file.loading && !live && !view.session) {
        showPreview(view,file);
        file.blob ??= await DeckCatalog.read(file);
        if (view.file !== file) return;
        view.download.disabled = false;
        if (!panel.closest('.expanded')) return;
      }
      file.loading ??= (async () => {
        file.blob ??= await DeckCatalog.read(file);
        return build(file, format, view.onComment);
      })();
      const model = await file.loading;
      if (view.file !== file) return;
      panel.querySelector('.warning').textContent = '';
      panel.querySelector('.actions').hidden = false;
      if (view.assembly) return redraw(view);
      if (view.drive) view.walls.disabled = view.drive.disabled = false;
      if (file.json?.id === 'chick') {
        view.resetPip ??= pipControls(panel.closest('article'),model,() => redraw(view),() => view.state);
      }
      if (!view.session?.ready || view.session.inspect) view.model = model;
      view.state ??= {...model.initial};
      if (file.discs) view.resetDiscs ??= discControls(view);
      view.download.disabled = false;
      redraw(view);
    } catch (error) {
      if (view.file !== file) return;
      file.loading = null;
      panel.querySelector('.warning').textContent = 'Could not load ' + file.name + '.';
      panel.querySelector('.actions').hidden = true;
      console.error(error);
    }
  }

  function create(panel, onComment, onDownload, animation) {
    const canvas = panel.querySelector('canvas'), download = panel.querySelector('.download');
    const view = {panel, canvas, download, axes:panel.querySelector('.axes'), onComment};
    controls(view);
    const tools = panel.querySelector('.assembly-views');
    if (tools) view.resetAssembly = assemblyControls(view,tools,animation);
    view.drive = panel.closest('article')?.querySelector('.drive-toggle');
    view.walls = panel.closest('article')?.querySelector('.wall-toggle');
    for (const button of [view.drive,view.walls]) {
      if (button) button.onclick = () => showMount(view,button.getAttribute('aria-pressed') === 'true' ? null : button);
    }
    download.onclick = () => onDownload(view.file);
    views.set(panel,view);
    resize.observe(panel);
    observer.observe(panel);
    return {
      restoreAssembly() {
        view.resetAssembly?.();
        view.resetDiscs?.();
        view.resetPip?.();
        if (view.assembly) showMount(view,null);
      },
      select(file, format) {
        if (view.file === file) return;
        this.restoreAssembly();
        view.resetDiscs = null;
        view.session?.inspect?.();
        view.projection = null;
        if (view.drive) view.walls.disabled = view.drive.disabled = true;
        view.format = format;
        view.file = file;
        view.model = null;
        canvas.width = canvas.height = 1;
        canvas.setAttribute('aria-label',file?.name || 'Unavailable');
        download.disabled = true;
        download.title = 'Download ' + format.toUpperCase();
        download.setAttribute('aria-label', download.title);
        panel.querySelector('.warning').textContent = '';
        panel.querySelector('.actions').hidden = false;
        if (view.visible) load(view);
      },
      inspect(highlight) { return inspect(view,highlight); },
      edit(editor) {
        this.restoreAssembly();
        return startSession(view,editor);
      },
      redraw() { if (view.visible) redraw(view); },
      focus() {
        if (panel.closest('.expanded')) activate(view);
        canvas.focus({preventScroll:true});
      }
    };
  }

  function drawPoints(ctx,a,b) {
    if (b) {
      ctx.setLineDash([5,4]);
      ctx.strokeStyle = '#d79500';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const [position,label,color] of [[a,'A','#00877f'],[b,'B','#ffc12e']]) {
      if (!position) continue;
      const [x,y] = position;
      ctx.fillStyle = color;
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x,y,11,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = label==='A' ? 'white' : '#1c2125';
      ctx.fillText(label,x,y+4);
    }
  }

  return {create,drawPoints};
})();
