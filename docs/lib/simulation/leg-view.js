'use strict';

// The UI consumes snapshots only. Changing a view never resets the solver.
function DeckLegPanel(change,selection) {
  const $=id=>document.getElementById(id);
  const stage=$('leg-stage'), toggle=$('sim-mechanics'), floor=$('sim-floor');
  const side=$('sim-leg-side'), reset=$('sim-leg-defaults');
  const whole=$('sim-robot'), suspension=$('sim-suspension'), control=$('sim-control');
  let config, robot=false;
  const fields=[], jointNames=['Upper','Lower','Roll'];
  const joints=['L','R'].flatMap(side=>jointNames.map(name=>side+' '+name));
  $('leg-joints').replaceChildren();
  const rows=joints.map(name=>{
    const row=document.createElement('tr');
    const cells=[name,'','',''].map(value=>{
      const cell=document.createElement('td');
      cell.textContent=value;
      row.append(cell);
      return cell;
    });
    $('leg-joints').append(row);
    return cells;
  });
  const scene=DeckLegScene($,selection);
  let settings, initial, current, open;
  let remembered={};
  function field(parent,key,name,min,max,index) {
    const label=document.createElement('label'), input=document.createElement('input');
    label.textContent=name;
    input.id='leg-'+key+(index??'');
    input.type='number';
    input.step='any';
    label.append(input);
    $(parent==='push'?'sim-push-fields':'sim-leg-'+parent).append(label);
    const value=()=>index===undefined?settings[key]:settings[key][index];
    fields.push({input,label,update(){
      if (key==='grams') [min,max]=robot?config.massBounds(index):config.massBounds(settings.side,index);
      input.min=String(min);
      input.max=String(max);
      input.value=String(value());
      input.title=min+' to '+max;
    }});
    input.onchange=()=>{
      const next=structuredClone(settings), n=input.value===''?NaN:Number(input.value);
      if (index===undefined) next[key]=n;
      else next[key][index]=n;
      if (config.valid(next)) change(next);
      else {
        input.value=String(value());
        $('sim-leg-error').textContent=name+' must be '+(key==='gains'?'±5 to ±20':min+' to '+max)+'. Kept '+value()+'.';
      }
    };
  }
  function buildFields() {
    for (const f of fields) f.label.remove();
    fields.length=0;
    for (const [id,[label,min,max]] of Object.entries(config.fields))
      field(id==='payloadG'?'load':id.startsWith('push')?'push':'fields',id,label,min,max);
    const trace=$('leg-trace');
    trace.replaceChildren();
    rows.forEach((row,i)=>{
      row[0].parentElement.hidden=!robot && i>=3;
      if (!robot && i>=3) return;
      const name=robot?joints[i]:jointNames[i];
      row[0].textContent=name;
      trace.add(new Option(name,String(i)));
      field('calibration','centers',name+' zero (µs)',1300,1700,i);
      field('calibration','gains',name+' (µs/°)',-20,20,i);
    });
    settings.grams.forEach((g,i)=>field('groups','grams',DeckStudy.massLabel(settings.side,i),0,0,i));
  }
  toggle.onchange=()=>change(toggle.checked?(remembered[side.value]||DeckLegSettings.defaults()):undefined);
  whole.onchange=()=>change(whole.checked?(remembered.robot||DeckRobotSettings.defaults()):undefined);
  suspension.onchange=()=>change({...settings,support:suspension.value});
  control.onchange=()=>change({...settings,playback:control.value==='recorded'});
  floor.onchange=()=>change({...settings,floor:floor.checked});
  reset.onclick=()=>change(config.defaults(settings.side));
  side.onchange=()=>{
    const next=remembered[side.value]||config.defaults(side.value);
    const {centers,gains,grams}=next;
    change({...settings,side:side.value,centers,gains,grams});
  };
  function visible(on) {
    stage.hidden=!on;
  }
  function configure(plan) {
    const enabled=plan.mechanical && !plan.problem;
    $('sim-rig').hidden=!enabled;
    const next=enabled?plan.options.leg:null;
    robot=next?.side==='robot';
    settings=next;
    toggle.checked=!!settings && !robot;
    whole.checked=robot;
    $('sim-leg-controls').hidden=!settings;
    $('sim-leg-error').textContent='';
    $('sim-world').hidden=$('sim-support-kind').hidden=$('sim-mounted').hidden=!robot;
    $('sim-fixed').hidden=$('sim-manual').hidden=$('sim-floor-label').hidden=robot;
    $('leg-metrics').hidden=robot;
    $('robot-metrics').hidden=!robot;
    $('robot-push').hidden=true;
    stage.dataset.mode=robot?'robot':'leg';
    if (!settings) { visible(false); return; }
    remembered[settings.side]=settings;
    const type=robot?DeckRobotSettings:DeckLegSettings;
    if (config!==type) {config=type;buildFields();}
    if (robot) {
      suspension.value=settings.support;
      control.value=settings.playback?'recorded':'live';
      $('sim-push-hint').textContent='120 ms push at the deck. Positive pushes right, negative pushes left. Set 0 N for no timed push. Buttons apply 0.4 N.';
    } else {
      side.value=settings.side;
      floor.checked=settings.floor;
    }
    $('sim-rig-note').textContent='Servo reference at 4.8 V. '+(robot?'The stand releases at 1.25 s. Body motion drives the IMU. ':
      'The hip stays fixed and the IMU uses your inputs. ')+'Changing settings clears the current run.';
    fields.forEach(f=>f.update());
    initial=(robot?DeckRobot:DeckLeg)(plan.routing.fixture,settings).snapshot();
    const outputs=Object.values(plan.routing.gpio);
    open=plan.routing.fixture.motors.map(id=>!outputs.includes(plan.routing.servos.find(s=>s.id===id).input));
    $('sim-leg-mass').textContent=initial.massG.toFixed(1)+' g moving · '+settings.payloadG+(robot?' g of deck load included':' g of ankle load included');
    $('leg-title').textContent=robot?'DUO · '+(settings.support==='free'?'Free-standing':'Spring support'):'DUO · '+(settings.side==='left'?'Left':'Right')+' leg · Fixed hip';
    scene.configure(plan.routing.fixture,settings,robot?plan.routing.terrain:null);
  }
  function plot() {
    const i=Math.max(0,$('leg-trace').selectedIndex);
    const actual=(robot?7:4)+i;
    const peak=current.history.reduce((m,r)=>Math.max(m,Math.abs(r[1+i]),Math.abs(r[actual])),0);
    const span=[5,10,15,20,25].find(n=>n>=peak)||25;
    $('leg-span').textContent='±'+span+'°';
    for (const [key,index] of [['target',1+i],['angle',actual]]) {
      let d='',prev=null;
      for (const row of current.history) {
        const y=row[index];
        if (y!==null) {
          const x=(300-(current.history.at(-1)[0]-row[0])*.15).toFixed(1);
          d+=(prev===null?'M'+x+' ':key==='target'?'H'+x+'V':'L'+x+' ')+(29-y*27/span).toFixed(2);
        }
        prev=y;
      }
      $('leg-'+key).setAttribute('d',d);
    }
  }
  $('leg-trace').onchange=plot;
  function paint() {
    const s=current;
    const format=(n,unit)=>n===null?'—':n.toFixed(1)+unit;
    let state=s.held?(robot?'On stand':'Held until PWM starts'):s.released?'Released':open.some(Boolean)?'Open servo input':
      s.saturated?'Torque limited':s.command.some(a=>a===null)?'Waiting for pulses':'Driven';
    if (robot) {
      if (s.fallen) state='Fallen · '+state;
      $('robot-roll').textContent=format(s.attitude[0],'°');
      $('robot-pitch').textContent=format(s.attitude[1],'°');
      $('robot-height').textContent=format(s.position[2],' mm');
      $('robot-left').textContent=s.normal[0].toFixed(2)+' N';
      $('robot-right').textContent=s.normal[1].toFixed(2)+' N';
      $('robot-support').textContent=s.held?'Held':s.supportN.toFixed(2)+' N';
      $('robot-push').hidden=!s.push;
      $('robot-push').textContent=(s.push<0?'← ':'→ ')+Math.abs(s.push).toFixed(2)+' N';
      $('leg-range').textContent='Slip L / R · '+s.slip.map(n=>n.toFixed(1)).join(' / ')+' mm';
    } else {
      for (const key of ['travel','lift']) $('leg-'+key).textContent=format(s[key],' mm');
      $('leg-force').textContent=s.force.toFixed(2)+' N';
      $('leg-peak').textContent=s.peakForce.toFixed(2)+' N';
      $('leg-range').textContent='Stroke '+format(s.stroke,' mm')+' · Peak error '+format(s.peakError,'°');
    }
    $('leg-state').textContent=state+(s.stopped?' · Limit reached':'');
    rows.forEach((row,i)=>{
      if (i>=s.angle.length) return;
      row[1].textContent=open[i]?'Open':format(s.command[i],'°');
      row[2].textContent=format(s.angle[i],'°');
      row[3].textContent=format(s.torque[i],'');
    });
    plot();
    scene.draw(s);
  }
  function render(sample,active,hidden) {
    toggle.disabled=whole.disabled=suspension.disabled=control.disabled=active;
    if (!settings) return;
    side.disabled=floor.disabled=reset.disabled=active;
    for (const {input} of fields) input.disabled=active;
    current=sample||initial;
    if (robot) $('sim-balance').textContent='Peak roll '+current.peakRoll.toFixed(1)+'° · Peak floor force '+current.peakForce.toFixed(2)+' N · Peak error '+current.peakError.toFixed(1)+'°';
    visible(!hidden);
    if (!stage.hidden) paint();
  }
  function detach() {
    visible(false);
    remembered={};
    settings=initial=current=open=undefined;
    scene.dispose();
  }
  return {configure,render,hide:()=>visible(false),detach};
}

// Always provide scaled orthographic projections, including without WebGL.
function DeckLegProjection(svg,fixture,settings) {
  svg.replaceChildren();
  svg.setAttribute('viewBox','-110 -195 220 236');
  svg.setAttribute('aria-label','Side and front views of the DUO leg');
  function shape(tag,attrs) {
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [name,val] of Object.entries(attrs)) node.setAttribute(name,val);
    svg.append(node);
    return node;
  }
  if (settings.floor) shape('path',{d:'M-109 '+settings.gapMm+'h218',stroke:'currentColor','stroke-width':1});
  function segment(color,width) {
    const node=shape('path',{fill:'none',stroke:color,'stroke-width':width,'stroke-linecap':'round'});
    return points=>node.setAttribute('d','M'+points.map(([x,z])=>x+','+-z).join('L'));
  }
  const link=()=>segment('#3399bb',5);
  const fixed=()=>segment('currentColor',6);
  const sole=()=>segment('#db9615',5);
  const bars=[link(),link(),link(),link()], knee=fixed(), fork=fixed(), hip=fixed(), foot=sole();
  const front=[link(),link()], roll=sole(), support=fixed();
  const b=fixture.links[0][1];
  return s=>{
    const [,[,u,v],[,y,z]]=s.shifts;
    const X=-35, K=X+b+u, A=X+y;
    hip([[X-16,164],[X+16,164]]);
    knee([[K-12,118+v],[K+12,118+v],[K+12,94+v],[K-12,94+v],[K-12,118+v]]);
    fork([[A-12,48+z],[A,21+z],[A+12,48+z],[A-12,48+z]]);
    for (const [i,d] of [-12,12].entries()) {
      bars[i]([[X+d,164],[K+d,118+v]]);
      bars[2+i]([[K+d,94+v],[A+d,48+z]]);
    }
    foot([[A-29.5,2.5+z],[A+29.5,2.5+z]]);
    support([[44,164],[76,164]]);
    front[0]([[60,164],[60,106+v]]);
    front[1]([[60,106+v],[60,21+z]]);
    const a=s.angle[2]*Math.PI/180;
    roll([-19,19].map(x=>[60+x*Math.cos(a)-18.5*Math.sin(a),21+z-x*Math.sin(a)-18.5*Math.cos(a)]));
  };
}

// Project the same floating pose without relying on a graphics context.
function DeckRobotProjection(svg,fixture,settings) {
  svg.replaceChildren();
  svg.setAttribute('viewBox','-180 -255 360 295');
  svg.setAttribute('aria-label','DUO robot with two articulated legs and floor');
  function line(color,width) {
    const node=document.createElementNS('http://www.w3.org/2000/svg','path');
    for (const [k,v] of Object.entries({stroke:color,'stroke-width':width,'stroke-linecap':'round',fill:'none'}))
      node.setAttribute(k,v);
    svg.append(node);
    return points=>node.setAttribute('d','M'+points.map(p=>p.join(',')).join('L'));
  }
  line('currentColor',1)([[-180,0],[180,0]]);
  const hips=line('#748aa0',17), deck=line('#337d98',25), sensor=line('#57ceae',10);
  const load=line('#dca137',12);
  const legs=fixture.ankles.map(()=>[line('#e7692b',8),line('#4487b0',8),line('#738297',14),line('#dca137',6)]);
  return s=>{
    const [x,y,z,w]=s.quaternion;
    function project(a,b,c,stage=0) {
      const shift=s.shifts[stage];
      a+=shift[0]; b+=shift[1]; c+=shift[2]-fixture.hips[2];
      const X=a*(1-2*(y*y+z*z))+2*b*(x*y-z*w)+2*c*(x*z+y*w);
      const Y=2*a*(x*y+z*w)+b*(1-2*(x*x+z*z))+2*c*(y*z-x*w);
      const Z=2*a*(x*z-y*w)+2*b*(y*z+x*w)+c*(1-2*(x*x+y*y));
      return [.92*X+.39*Y+Math.max(-30,Math.min(30,s.position[0])), -Z-s.position[2]];
    }
    hips([project(-33,0,164),project(33,0,164)]);
    deck([project(-47,0,193),project(47,0,193)]);
    sensor([project(...fixture.imu),project(...fixture.imu)]);
    if (settings.payloadG) load([project(settings.offsetMm-6,0,220),project(settings.offsetMm+6,0,220)]);
    legs.forEach(([upper,lower,knee,foot],i)=>{
      const sign=i?1:-1, k=i*2+1, dy=fixture.links[0][1], a=s.angle[3*i+2]*Math.PI/180;
      const top=project(sign*30,dy,118,k), base=project(sign*30,dy,94,k);
      upper([project(sign*30,0,164),top]);
      knee([top,base]);
      lower([base,project(sign*30,0,48,k+1),project(sign*23.5,0,21,k+1)]);
      foot([-19,19].map(u=>project(sign*23.5+u*Math.cos(a)-18*Math.sin(a),0,21-u*Math.sin(a)-18*Math.cos(a),k+1)));
    });
  };
}

// Keep all mesh transforms in assembly millimeters. The view and the solver
// both use the same group membership, pivots and stage translations.
async function DeckLegAssembly(fixture) {
  const T=THREE;
  const group=new T.Group(), layers=[], meshes=new Map();
  const axis=[new T.Vector3(1,0,0),new T.Vector3(1,0,0),new T.Vector3(0,1,0)];
  if (fixture.personal) await DeckModules.loadModels();
  for (const g of fixture.groups) for (const member of g.members) {
    const {instance}=member;
    // Resolve only the offline catalog, never a URL from a personal file.
    const encoded=fixture.personal?(instance.helper?helperCatalog[instance.helper]?.obj:
      partCatalog[instance.part+'.obj']):member.encoded;
    if (!encoded) throw Error('Missing DUO geometry for '+instance.id+'.');
    const key=encoded.src+'/'+encoded.key;
    if (!meshes.has(key)) {
      const obj=new T.OBJLoader().parse(await (await DeckCatalog.unpack(encoded)).text());
      meshes.set(key,obj);
    }
    const node=preparePart(meshes.get(key).clone(),instance).group;
    const material=new T.MeshStandardMaterial({color:instance.color||'#387bc0',side:T.DoubleSide,roughness:.65});
    node.traverse(m=>{if (m.isMesh) m.material=material;});
    group.add(node);
    layers.push({instance,node,home:node.position.clone(),orientation:node.quaternion.clone(),
      pivot:g.pivot && new T.Vector3().fromArray(g.pivot),g});
  }
  const extent=new T.Box3().setFromObject(group).getSize(new T.Vector3());
  const offsets=explodedOffsets({group,extent},{layers,json:{id:'robot-duo'}});
  let marker;
  if (fixture.side==='robot') {
    marker=new T.OBJLoader().parse('v -10 -10 0\nv 10 -10 0\nv 10 10 0\nv -10 10 0\nv 0 0 14\nf 1 2 5\nf 2 3 5\nf 3 4 5\nf 4 1 5\nf 4 3 2 1');
    marker.traverse(m=>{if (m.isMesh) m.material=new T.MeshStandardMaterial({color:'#ffbd25',side:T.DoubleSide});});
    group.add(marker);
  }
  const cover=DeckCatalog.duoCover(layers.map(l=>l.instance));
  const lift=new T.Vector3(...cover.travel);
  function pose(s,exploded,settings,opened=false) {
    if (s.robot) {
      group.quaternion.fromArray(s.quaternion);
      group.position.fromArray(s.position).sub(new T.Vector3().fromArray(fixture.hips).applyQuaternion(group.quaternion));
      marker.visible=!!settings?.payloadG && !exploded;
      if (marker.visible) marker.position.set(settings.offsetMm,0,215);
    }
    const shifts=s.shifts.map(r=>new T.Vector3().fromArray(r));
    layers.forEach(({node,g,pivot,home,orientation},i)=>{
      const p=node.position.copy(home);
      node.quaternion.copy(orientation);
      if (pivot) {
        const a=s.angle[g.axis]*Math.PI/180;
        p.sub(pivot).applyAxisAngle(axis[g.axis%3],a).add(pivot);
        node.rotateOnWorldAxis(axis[g.axis%3],a);
      }
      p.add(shifts[g.stages]);
      if (exploded) p.add(offsets[i]);
      else if (opened) {
        const {id,owner}=layers[i].instance;
        if (cover.parts.includes(owner||id)) {
          if (id.endsWith('/screw')) p.add(new T.Vector3(0,0,-cover.withdraw).applyQuaternion(orientation));
          else p.add(lift);
        }
      }
    });
  }
  return {group,pose,layers};
}

function DeckLegScene($,selection) {
  let detach,observer;
  const box=$('leg-scene'), svg=$('leg-projection'), caption=$('leg-caption');
  const explode=$('leg-explode'), reset=$('leg-reset'),deck=$('leg-deck');
  let fixture,settings,projection,current,model,renderer,scene,camera,grid;
  let azimuth,elevation,zoom,exploded=false,opened=false,drag,width,height;
  const assemblies=new WeakMap();
  let terrain,terrainGroup;
  function home() { azimuth=fixture.side==='robot'?1.1:.56; elevation=.16; zoom=1; }
  function redraw() {
    if (!model || !current || $('leg-stage').hidden) return;
    const w=box.clientWidth, h=box.clientHeight;
    if (!w || !h) return;
    model.pose(current,exploded,settings,opened);
    terrainGroup?.userData.update(current.collisions,exploded || opened);
    const sign=fixture.side==='left'?-1:1, robot=current.robot;
    const center=robot?new THREE.Vector3(0,0,106).applyQuaternion(model.group.quaternion).add(model.group.position):
      new THREE.Vector3(sign*20,-7,85);
    const {x,y,z}=center;
    const scale=Math.min(w/(exploded?470:robot?316:205),h/(exploded?555:opened?400:robot?285:249))*zoom;
    camera.left=-(camera.right=w/(2*scale));
    camera.bottom=-(camera.top=h/(2*scale));
    camera.updateProjectionMatrix();
    camera.position.set(x+sign*400*Math.cos(azimuth)*Math.cos(elevation),
      y-400*Math.sin(azimuth)*Math.cos(elevation),z+400*Math.sin(elevation));
    camera.lookAt(x,y,z);
    grid.visible=(robot || settings.floor) && !exploded;
    grid.scale.setScalar(robot?2:1);
    grid.position.set(Math.round(x/20)*20,Math.round(y/20)*20,robot?0:-settings.gapMm);
    if (width!==w || height!==h) {
      renderer.setSize(w,h,false);
      width=w;
      height=h;
    }
    renderer.render(scene,camera);
  }
  function setup() {
    const T=THREE;
    scene=new T.Scene();
    camera=new T.OrthographicCamera(-1,1,1,-1,.1,1200);
    camera.up.set(0,0,1);
    scene.add(new T.HemisphereLight(0xffffff,0x8999af,1.9));
    for (const sign of [-1,1]) {
      const light=new T.DirectionalLight(0xffffff,1.65);
      light.position.set(sign*140,-80,200);
      scene.add(light);
    }
    let obj='';
    for (let i=-100;i<=100;i+=10)
      obj+='v '+i+' -100 0\nv '+i+' 100 0\nl -2 -1\nv -100 '+i+' 0\nv 100 '+i+' 0\nl -2 -1\n';
    grid=new T.OBJLoader().parse(obj);
    grid.traverse(m=>{ if (m.material) m.material=new T.LineBasicMaterial({color:0x8192a3,transparent:true,opacity:.48}); });
    scene.add(grid);
    renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    const canvas=renderer.domElement;
    canvas.setAttribute('aria-label','DUO mechanism in 3D. Drag to rotate and scroll to zoom.');
    canvas.onpointerdown=e=>{
      drag=[e.clientX,e.clientY,azimuth,elevation];
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onpointermove=e=>{
      if (!drag) return;
      azimuth=drag[2]+(e.clientX-drag[0])*.009;
      elevation=Math.max(-1.48,Math.min(1.48,drag[3]+(e.clientY-drag[1])*.009));
      redraw();
    };
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      zoom=Math.min(5,Math.max(.5,zoom*Math.exp(-e.deltaY*.001)));
      redraw();
    },{passive:false});
    box.append(canvas);
    observer=new ResizeObserver(redraw);
    observer.observe(box);
  }
  reset.onclick=()=>{home(); redraw();};
  function inspect(explodeView,openView) {
    exploded=explodeView;
    opened=openView;
    deck.textContent=opened?'Close deck':'Open deck';
    deck.setAttribute('aria-pressed',String(opened));
    explode.textContent=exploded?'Assemble':'Explode';
    explode.setAttribute('aria-pressed',String(exploded));
    zoom=1;
    redraw();
  };
  explode.onclick=()=>inspect(!exploded,false);
  deck.onclick=()=>inspect(false,!opened);
  async function load(f) {
    if (!window.WebGL2RenderingContext) return;
    try {
      await DeckModules.load(DeckModules.geometry);
      if (!assemblies.has(f)) assemblies.set(f,DeckLegAssembly(f));
      const next=await assemblies.get(f);
      if (fixture!==f || model===next) return;
      if (!renderer) setup();
      model=next;
      scene.add(model.group);
      if (terrain) {
        terrainGroup=DeckTerrainMesh(terrain);
        scene.add(terrainGroup);
      }
      renderer.domElement.hidden=false;
      redraw();
      detach=selection?.attach(renderer.domElement,model.group,camera,
        model.layers.map(({node,instance})=>({id:instance.id,node})),redraw);
      svg.style.display='none';
      explode.hidden=reset.hidden=false;
      deck.hidden=f.side!=='robot';
      caption.textContent='Drag to rotate · Scroll to zoom';
    } catch (error) {
      if (fixture!==f) return;
      console.warn('Using DUO projections',error);
      if (renderer) renderer.domElement.hidden=true;
      model=null;
      caption.textContent='Schematic · 3D unavailable';
    }
  }
  function clear() {
    if (terrainGroup) {
      scene.remove(terrainGroup);
      terrainGroup.traverse(m=>{if (m.isMesh) {m.geometry.dispose();m.material.dispose();}});
      terrainGroup=null;
    }
    if (model) {
      detach?.();
      scene.remove(model.group);
      if (fixture.personal) {
        assemblies.delete(fixture);
        model.group.traverse(m=>{if (m.isMesh) {m.geometry.dispose();m.material.dispose();}});
      }
    }
    if (renderer) renderer.domElement.hidden=true;
    model=current=drag=null;
    fixture=terrain=detach=undefined;
  }
  function dispose() {
    clear();
    observer?.disconnect();
    renderer?.domElement.remove();
    renderer?.dispose();
    renderer=observer=scene=grid=camera=projection=settings=width=height=undefined;
  }
  function configure(f,o,world) {
    settings=o;
    projection=(f.side==='robot'?DeckRobotProjection:DeckLegProjection)(svg,f,settings);
    if (fixture===f && terrain===world) return;
    clear();
    terrain=world;
    fixture=f;
    home();
    svg.style.display='';
    inspect(false,false);
    deck.hidden=explode.hidden=reset.hidden=true;
    caption.textContent=f.side==='robot'?'DUO · Schematic':'Side / front';
    load(f);
  }
  return {configure,dispose,draw(s) {
    current=s;
    if (model) redraw();
    else projection(s);
  }};
}
