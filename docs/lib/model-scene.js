'use strict';

// A surface owns its camera and installed instances. Geometry, edge data
// and one WebGL context are shared by all surfaces, including live cards.
const DeckModelScene = (() => {
  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  const T = THREE;
  const selectionColor = '#00c6ba';
  const scene = new T.Scene();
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
      ready.catch(() => { if (sources.get(key)===source) sources.delete(key); });
    }
    source.count++;
    try {
      const piece = meshFor((await source.ready).clone(),'obj',instance);
      piece.source = source;
      return piece;
    } catch (error) {
      if (!--source.count && sources.get(key)===source) sources.delete(key);
      throw error;
    }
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
      return {group, edges, meshes};
    }
    const {extent,initial} = partPreviewPose(group,size,preview);
    return {group, extent, initial, material, edges, meshes, layered:preview.showFinish};
  }

  function axes(view,camera) {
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

  function graphics() {
    if (renderer === undefined) {
      try { renderer = new T.WebGLRenderer({antialias:true, alpha:true}); }
      catch { renderer = null; }
    }
    return !!renderer;
  }

  function render(view) {
    const {canvas, model, state} = view;
    if (!model || !view.visible || !canvas.clientWidth || (model.image && !model.image.naturalWidth)) return;
    const ratio = Math.min(model.image ? 2 : 2.5, Math.max(1.5, devicePixelRatio));
    const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio);
    const {extent, initial, group, material, edges} = model;
    const {angle, elevation, zoom} = state;
    const frame=view.framing;
    const camera=view.camera ??= frame ? new T.OrthographicCamera() : new T.PerspectiveCamera();
    const distance=frame?.distance ?? 2*extent.length();
    const wide = Math.max(extent.x,extent.y), short = Math.min(extent.x,extent.y);
    const projectedWidth = wide*Math.cos(.59) + short*Math.sin(.59);
    const projectedHeight = (wide*Math.sin(.59) + short*Math.cos(.59))*Math.sin(initial.elevation) + extent.z*Math.cos(initial.elevation);
    if (frame) {
      // Worker views specify a physical field of view in millimeters.
      const scale=Math.min(w/frame.width,h/frame.height)*zoom;
      camera.left=-(camera.right=w/(2*scale));
      camera.bottom=-(camera.top=h/(2*scale));
    } else {
      const scale = Math.min(w*.76/projectedWidth,h*.74/projectedHeight)*zoom;
      camera.aspect = w/h;
      camera.fov = 360/Math.PI*Math.atan(h/(2*scale*distance));
    }
    const x = Math.cos(angle), y = Math.sin(angle), z = Math.sin(elevation), r = Math.cos(elevation);
    const focus=frame?.focus || new T.Vector3();
    camera.position.set(x*r,y*r,z).multiplyScalar(distance).add(focus);
    // Keep an unambiguous screen up direction in the exact top and bottom views.
    camera.up.set(-x*z,-y*z,r);
    camera.near = frame ? .01 : distance*.05;
    camera.far = (frame ? 3 : 2)*distance;
    camera.updateProjectionMatrix();
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    if (view.overlay || frame) {
      view.projection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
      view.renderZoom = zoom;
    }
    if (view.axes) axes(view,camera);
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
    if (!graphics() && frame) throw Error('WebGL unavailable.');
    if (!renderer) {
      paintTriangles(view,ctx,camera);
      view.overlay?.(ctx,camera,ratio);
      return;
    }
    if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w,h,false);
    if (material && view.format === 'obj') material.color.setHex(isDark() ? 0xb6c8df : 0x535e6c);
    for (const mesh of model.meshes) mesh.material.wireframe = view.wire;
    const dark = isDark();
    for (const edge of edges) {
      edge.visible = !view.wire;
      if (model.bodies)
        edge.material.color.setHex(dark && edge.parent.userData.faded ? 0xb9cddd : 0x21364a);
    }
    // Front fill keeps the chick's visor and fine facial details readable.
    key.intensity = model.sourceId === 'chick' ? 3.65 : 2.15;
    scene.add(group);
    if (view.world) scene.add(view.world);
    try { renderer.render(scene,camera); }
    finally {
      scene.remove(group);
      if (view.world) scene.remove(view.world);
    }
    ctx.drawImage(renderer.domElement,0,0);
    view.overlay?.(ctx,camera,ratio);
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
  function paintTriangles(view,ctx,camera) {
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
      if (!assemblyVisible(mesh)) continue;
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

  async function part(file, format, onComment) {
    const data = format === 'obj' ? await file.blob.text() : await file.blob.arrayBuffer();
    if (file.editable && !file.preview) onComment(file, data);
    const mesh = format === 'obj' ? new T.OBJLoader().parse(data) : new T.Mesh(new T.STLLoader().parse(data));
    return meshFor(mesh, format, undefined, file);
  }

  function initialCamera(model) {
    if (model.sourceId === 'chick') {
      model.initial = {angle:-1.30,elevation:.12,zoom:1.16};
    }
    if (model.sourceId === 'feetech-st3215') model.initial = {angle:1.04,elevation:.34,zoom:1.19};
    if (model.sourceId === 'rds3218') model.initial = {angle:.23,elevation:.24,zoom:1.13};
    if (model.sourceId === 'robot-duo') model.initial = {angle:-.81,elevation:.32,zoom:1.13};
    if (model.sourceId === 'robot-stride') model.initial = {angle:-.88,elevation:.32,zoom:1.26};
    if (model.resolved.cover?.rat) model.initial = {angle:-1.19, elevation:.59, zoom:1.13};
  }

  function visibleBounds(model) {
    // Three's setFromObject includes invisible subtrees. Isolated views
    // must frame just the installed parts that are actually on display.
    const box = new T.Box3();
    model.group.updateMatrixWorld();
    for (const child of model.group.children) if (child.visible) box.expandByObject(child);
    return box;
  }

  function fit(model) {
    model.group.position.set(0,0,0);
    const box = visibleBounds(model);
    model.group.position.sub(box.getCenter(new T.Vector3()));
    model.extent = box.getSize(new T.Vector3());
  }

  function initialize(model) {
    fit(model);
    const {extent,bodies} = model;
    model.fastener = bodies.length===1 && !!bodies[0].instance.fastener;
    model.initial = componentPreviewPose(model.fastener);
    if (bodies.length>1) {
      // Shallow panels are most useful with their front face in view.
      model.initial = extent.z < .24*Math.min(extent.x,extent.y) ?
        {angle:-1.27,elevation:1.09,zoom:1.1} : extent.z < extent.x*.6 ?
          {angle:-1.15,elevation:.42,zoom:1.16} : {angle:-1.17,elevation:.78,zoom:1.1};
    }
    initialCamera(model);
  }

  function release({promise,encoded}) {
    promise.then(piece=>{
      const key = encoded?.key || encoded;
      const last = --piece.source.count===0;
      if (last && sources.get(key)===piece.source) sources.delete(key);
      const materials = new Set();
      for (const node of [...piece.edges,...piece.meshes]) {
        // Generated artwork has no shared source geometry.
        if (last || (node.isMesh && !outlines.has(node.geometry))) node.geometry.dispose();
        materials.add(node.material);
      }
      for (const material of materials) material.dispose();
    },()=>{});
  }

  // Always derive a finish from its original material. A cutaway can
  // temporarily make an already transparent wall more transparent.
  function fade(piece,level) {
    if ((piece.fade || 0)===level) return;
    piece.fade = level;
    if (!piece.finish) {
      piece.finish = new Map();
      for (const node of [...piece.meshes,...piece.edges]) {
        const {material} = node;
        const {opacity,transparent,depthWrite,side} = material;
        piece.finish.set(material,{opacity,transparent,depthWrite,side});
      }
    }
    for (const mesh of piece.meshes) mesh.userData.faded = !!level;
    for (const [material,original] of piece.finish) {
      Object.assign(material,original);
      if (level) {
        material.transparent = true;
        material.depthWrite = false;
        const edge = material.isLineBasicMaterial;
        material.opacity *= level===2 ? .10 : edge ? .22 : .24;
        if (!edge) material.side = T.FrontSide;
      }
      material.needsUpdate = true;
    }
  }

  function append(model,piece) {
    model.group.add(piece.group);
    model.meshes.push(...piece.meshes);
    model.edges.push(...piece.edges);
  }

  function ghost(model,group) {
    const copy = group.clone(), meshes = [], edges = [];
    copy.traverse(node=>{
      if (node.isMesh) meshes.push(node);
      if (node.isLineSegments) edges.push(node);
    });
    append(model,{group:copy,meshes,edges});
  }

  // Legacy demonstrations drive the named parts directly. Record each
  // generated screw/insert in its owner's frame once per revision. A
  // solver frame supplies those bodies itself, so it needs no second pass.
  function followers(bodies) {
    const byId=new Map(bodies.map(b=>[b.instance.id,b.piece.group]));
    const targets=[];
    for (const {owner,instance,piece:{group}} of bodies) {
      if (instance.id===owner) continue;
      const parent=byId.get(owner);
      if (!parent) continue;
      const inverse=parent.quaternion.clone().invert();
      targets.push({parent,group,
        local:group.position.clone().sub(parent.position).applyQuaternion(inverse),
        rotation:inverse.multiply(group.quaternion)});
    }
    return ()=>{
      for (const {parent,group,local,rotation} of targets) {
        group.position.copy(local).applyQuaternion(parent.quaternion).add(parent.position);
        group.quaternion.copy(parent.quaternion).multiply(rotation);
      }
    };
  }

  function create() {
    const model = {group:new T.Group(),layered:true,meshes:[],edges:[],bodies:[]};
    const pool = new Set();
    let revision = 0, cut, transparent = new Set();

    function prune(active) {
      for (const entry of pool) if (!active.has(entry)) {
        pool.delete(entry);
        release(entry);
      }
    }
    function dispose() {
      revision++;
      prune(new Set());
      model.group.clear();
      model.meshes = [];
      model.edges = [];
      model.bodies = [];
      model.resolved = model.followHardware = cut = null;
      transparent = new Set();
    }
    function assemble() {
      model.group.clear();
      model.meshes = [];
      model.edges = [];
      for (const {piece} of model.bodies) append(model,piece);
    }
    function resetPose() {
      // Discard any temporary drag copies, retaining every installed node.
      if (model.group.children.length!==model.bodies.length) assemble();
      for (const {piece,instance} of model.bodies) {
        piece.group.matrixAutoUpdate=true;
        placeInstance(piece.group,instance);
      }
    }
    // Capture a point on a neutral link, then follow it through all of its
    // parents. Even a hinge pivot can travel on a shared-drive mechanism.
    function anchor(id,pivot) {
      const {group}=model.bodies.find(b=>b.instance.id===id).piece;
      const local=new T.Vector3();
      if (pivot) local.fromArray(pivot).sub(group.position).applyQuaternion(group.quaternion.clone().invert());
      return ()=>local.clone().applyQuaternion(group.quaternion).add(group.position);
    }
    // A prescribed or simulated frame carries absolute assembly-space
    // displacements from neutral, including all parent transformations.
    // The world-space basis rotates the installed orientation exactly once.
    const delta=model.group.matrix.clone(),rotation=model.group.quaternion.clone();
    // A running inspection must keep the same separation at every time
    // sample. Compute it once on the neutral, unrotated assembly.
    let spread,opening;
    function frame(poses,mode,local) {
      const byId=new Map(poses.map(p=>[p.id,p]));
      resetPose();
      const {resolved}=model;
      if (mode==='explode' && !spread) {
        const {group}=model;
        const p=group.position.clone(),q=group.quaternion.clone();
        group.position.set(0,0,0);
        group.quaternion.identity();
        spread=explodedOffsets(model,{sourceId:resolved.sourceId,layers:resolved.layers,json:resolved.model,cover:resolved.cover});
        group.position.copy(p);
        group.quaternion.copy(q);
      }
      if (mode==='lid' && !opening) opening=coverOffsets(resolved);
      const offsets=mode==='explode'?spread:mode==='lid'?opening:null;
      for (const [i,{instance,owner,piece:{group}}] of model.bodies.entries()) {
        const pose=byId.get(instance.id);
        if (pose) {
          const [a,b,c]=pose.basis;
          delta.set(a[0],b[0],c[0],0,a[1],b[1],c[1],0,a[2],b[2],c[2],0,0,0,0,1);
          group.position.fromArray(pose.position);
          group.quaternion.premultiply(rotation.setFromRotationMatrix(delta));
        }
        // Keep a non-rigid local deformation (e.g. spring compression)
        // exact, even when the installed part has a rotated local axis.
        const transform=local?.(owner);
        if (transform) {
          group.updateMatrix();
          group.matrix.premultiply(transform);
          group.matrixAutoUpdate=false;
          if (offsets) {
            const shift=offsets[i];
            group.matrix.elements[12]+=shift.x;
            group.matrix.elements[13]+=shift.y;
            group.matrix.elements[14]+=shift.z;
          }
        } else if (offsets) group.position.add(offsets[i]);
      }
    }
    function drag(moving,copy,project) {
      for (const {instance,group} of moving) {
        const proposed = project(instance);
        if (!proposed) continue;
        if (copy) ghost(model,group);
        placeInstance(group,{...instance,...proposed});
      }
    }

    // One transaction installs a resolved revision, whether the consumer
    // is a gallery card or a workspace. Superseded parses never mutate it.
    async function mount(resolved,blob) {
      const request = ++revision;
      const {layers} = resolved;
      if (resolved===model.resolved) {
        prune(new Set(model.bodies.map(body=>body.entry)));
        resetPose();
        return model;
      }
      const available = new Map();
      for (const entry of pool) available.set(entry.id,entry);
      const entries = layers.map(layer=>{
        const {encoded,instance:{id}} = layer;
        const existing = available.get(id);
        if (existing && existing.encoded===encoded) return existing;
        const entry = {id,encoded,promise:instanceFor(layer,blob)};
        pool.add(entry);
        return entry;
      });
      let pieces;
      try {
        pieces = await Promise.all(entries.map(entry=>entry.promise));
      } catch (error) {
        if (request!==revision) return;
        prune(new Set(model.bodies.map(body=>body.entry)));
        throw error;
      }
      if (request!==revision) return;
      const first = !model.resolved;
      const bodies = pieces.map((piece,i)=>{
        const {instance} = layers[i];
        const owner = resolved.describe?.(instance.id).owner ?? instance.owner ?? instance.id;
        for (const mesh of piece.meshes) {
          mesh.userData.instanceId = owner;
          mesh.userData.componentId = instance.id;
        }
        return {piece,instance,owner,entry:entries[i]};
      });
      const topology = bodies.length!==model.bodies.length ||
        bodies.some(({piece},i)=>piece!==model.bodies[i].piece);
      spread=opening=null;
      model.bodies = bodies;
      model.resolved = resolved;
      model.sourceId = resolved.sourceId;
      model.inspections = {lid:resolved.cover};
      if (resolved.cover?.rat) {
        if (!bodies.some(({owner})=>/^(lid|shell)(-|$)/.test(owner))) model.inspections.lid = null;
        model.inspections.drive = ratInspection(model,false);
        model.inspections.walls = ratInspection(model,true);
      }
      if (topology) assemble();
      resetPose();
      model.followHardware=followers(bodies);
      if (first) initialize(model);
      prune(new Set(entries));
      return model;
    }

    // The session has already checked that every physical field matches.
    // Retain the mounted nodes and their current pose, including inspections.
    function presentation(resolved) {
      model.resolved=resolved;
      model.bodies.forEach((body,i)=>{body.instance=resolved.layers[i].instance;});
    }
    function opacity(ids=transparent) {
      transparent = ids;
      for (const {piece,owner} of model.bodies)
        fade(piece,cut?.shell.has(owner) ? 2 : ids.has(owner) ? 1 : 0);
    }
    function cutaway(filter) {
      cut = filter;
      for (const {piece,owner} of model.bodies) piece.group.visible = !cut?.hidden(owner);
      opacity();
    }
    function highlight(selection=[],focusedId) {
      const pivot = selection.at(-1), moving = [];
      let selected, focused;
      for (const {instance,owner,piece} of model.bodies) {
        const {group} = piece;
        if (instance.id===pivot) selected = group;
        if (instance.id===focusedId) focused = group;
        const member = selection.includes(owner);
        if (member) moving.push({instance,group});
        const lit = member && (owner!==pivot || focusedId===pivot || instance.id===focusedId);
        for (const mesh of piece.meshes) {
          const base = instance.color || mesh.userData.tint || instance.defaultColor || '#566473';
          mesh.material.color.set(lit ? selectionColor : base);
        }
      }
      return {selected,focused,moving};
    }
    function pose(apply) {
      resetPose();
      for (const {instance,piece} of model.bodies) {
        const color = apply(instance,piece.group);
        for (const mesh of piece.meshes) mesh.material.color.set(color);
      }
    }
    return {mount,presentation,resetPose,highlight,opacity,cutaway,pose,frame,anchor,drag,dispose};
  }

  // Test the projected geometry just once, when the rectangle is complete.
  // This also selects enclosed parts behind other parts in either renderer.
  function enclosed(view,bounds) {
    const rect = view.canvas.getBoundingClientRect();
    const inside = new Set(), outside = new Set();
    const vertex = new T.Vector3();
    view.model.group.updateMatrixWorld();
    for (const mesh of view.model.meshes) {
      if (!assemblyVisible(mesh)) continue;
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

  function focus({session,model,projection}) {
    model.group.updateMatrixWorld();
    const box = new T.Box3();
    const target = session.focused;
    if (session.inspect && target && assemblyVisible(target)) box.expandByObject(target);
    else if (!session.inspect && session.moving?.length && !session.probe) {
      for (const {group} of session.moving) if (assemblyVisible(group)) box.expandByObject(group);
    }
    if (box.isEmpty()) box.copy(visibleBounds(model));
    if (box.isEmpty()) return;
    const center = box.getCenter(new T.Vector3());
    model.group.position.sub(center);
    box.translate(center.negate()).applyMatrix4(projection);
    const span = Math.max(box.max.x,box.max.y,-box.min.x,-box.min.y);
    if (Number.isFinite(span) && span>0) return .775/span;
  }

  // Save the framing independently of instance transforms. A grid camera,
  // isolated inspection and assembly can all use the same mounted root.
  function framing(model,state) {
    const position = model.group.position.clone(), {extent,initial} = model;
    const camera = {...state};
    return () => {
      Object.assign(state,camera);
      model.group.position.copy(position);
      model.extent = extent;
      model.initial = initial;
    };
  }

  // The same withdrawal paths serve an interactive lid, an inspection
  // over a worker frame, and the lightweight body-center projection.
  function coverOffsets({sourceId,cover,layers,describe}) {
    const moving=new Set(cover.parts);
    const bodies=layers.map(({instance})=>{
      const group=new T.Group();
      placeInstance(group,instance);
      return {instance,owner:describe?.(instance.id).owner||instance.owner||instance.id,piece:{group}};
    });
    if (cover.rat) {
      ratPreviewMotion({sourceId,bodies})(1);
      return bodies.map(({instance,piece})=>piece.group.position.sub(new T.Vector3(...instance.position)));
    }
    return bodies.map(({owner,instance,piece})=>{
      if (!moving.has(owner)) return new T.Vector3();
      if (cover.withdraw && instance.id.endsWith('/screw'))
        return new T.Vector3(0,0,-cover.withdraw).applyQuaternion(piece.group.quaternion);
      return new T.Vector3(...cover.travel);
    });
  }

  function inspection(model,state,mode) {
    const {group,bodies,resolved} = model, {cover} = resolved;
    const restoreCamera = framing(model,state);
    const isolated = mode==='walls' || mode==='drive';
    const lid = mode==='lid';
    const home = bodies.map(({piece:{group:node}})=>({
      node,position:node.position.clone(),rotation:node.quaternion.clone(),visible:node.visible
    }));
    let move;
    if (isolated) {
      const {initial,travel} = model.inspections[mode];
      model.initial = initial;
      Object.assign(state,initial);
      move = amount=>home.forEach(({node,position},i)=>{
        const delta = travel[i];
        node.visible = !!delta;
        if (delta) node.position.set(position.x+amount*delta[0],position.y+amount*delta[1],position.z);
      });
    } else if (lid && cover.rat) {
      move = ratPreviewMotion(model);
    } else {
      const offsets = lid ? coverOffsets(resolved) :
        explodedOffsets(model,{sourceId:resolved.sourceId,layers:resolved.layers,json:resolved.model,cover});
      const withdraw = lid && cover.withdraw;
      move = amount=>{
        const travel = withdraw ? Math.max(0,(amount-.25)/.75) : amount;
        home.forEach(({node,position},i)=>{
          const progress = withdraw && node.name.endsWith('/screw') ? Math.min(1,4*amount) : travel;
          node.position.copy(position).addScaledVector(offsets[i],progress);
        });
      };
    }

    // Only steer a default camera. Track deliberate orbit and pan during
    // animation separately from automatic changes in the framing.
    const {angle,elevation} = model.initial;
    const yaw = lid ? (cover.angle ?? angle)-angle : 0;
    const tilt = mode==='explode' ? Math.min(.61,Math.max(.4,elevation))-elevation : 0;
    let lastAngle = angle, lastElevation = elevation, follow = true;
    const lastPosition = group.position.clone(), pan = new T.Vector3();
    const offset = isolated ? new T.Vector3() : visibleBounds(model).getCenter(new T.Vector3());
    const delta = new T.Vector3();
    function track() {
      if (state.angle!==lastAngle || state.elevation!==lastElevation) follow = false;
      pan.add(delta.subVectors(group.position,lastPosition));
    }
    return {
      apply(amount) {
        track();
        move(amount);
        if (follow) {
          state.angle = lastAngle = angle+yaw*amount;
          state.elevation = lastElevation = elevation+tilt*amount;
        }
        fit(model);
        group.position.add(offset).add(pan);
        lastPosition.copy(group.position);
      },
      restore() {
        track();
        for (const {node,position,rotation,visible} of home) {
          node.position.copy(position);
          node.quaternion.copy(rotation);
          node.visible = visible;
        }
        const user = {...state};
        restoreCamera();
        if (!isolated) {
          if (!follow) Object.assign(state,user);
          state.zoom = user.zoom;
          group.position.add(pan);
        }
      }
    };
  }

  return {create,part,render,graphics,coverOffsets,fit,framing,focus,pick:pickAssembly,enclosed,inspection};
})();
