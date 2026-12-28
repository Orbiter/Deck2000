'use strict';

// The UI consumes snapshots only. Changing a view never resets the solver.
function DeckLegPanel(change,selection) {
  const $=id=>document.getElementById(id);
  const stage=$('leg-stage'), toggle=$('sim-mechanics'), floor=$('sim-floor');
  const side=$('sim-leg-side'), reset=$('sim-leg-defaults');
  const whole=$('sim-robot'), suspension=$('sim-suspension'), control=$('sim-control');
  const cell=$('sim-cell'), gait=$('sim-gait');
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
  cell.onchange=()=>change({...settings,cell:cell.checked});
  gait.onchange=()=>change({...settings,highStep:gait.value==='high'});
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
    const battery=robot && plan.routing.fixture.cell;
    $('sim-cell-label').hidden=!battery;
    cell.checked=!!battery && settings.cell!==false;
    $('leg-metrics').hidden=robot;
    $('robot-metrics').hidden=!robot;
    $('robot-feedback').hidden=!robot;
    $('robot-push').hidden=true;
    stage.dataset.mode=robot?'robot':'leg';
    if (!settings) { visible(false); scene.dispose(); return; }
    remembered[settings.side]=settings;
    const type=robot?DeckRobotSettings:DeckLegSettings;
    if (config!==type) {config=type;buildFields();}
    if (robot) {
      suspension.value=settings.support;
      gait.value=settings.highStep===false?'fast':'high';
      control.value=settings.playback?'recorded':'live';
      $('sim-push-hint').textContent='120 ms push at the deck. Positive pushes right, negative pushes left. Set 0 N for no timed push. Buttons apply 0.4 N.';
    } else {
      side.value=settings.side;
      floor.checked=settings.floor;
    }
    const support=robot && settings.support==='spring'?
      'The springs slide freely along the walking direction in Continuous mode and stay anchored in timed tests. ':'';
    $('sim-rig-note').textContent='Servo reference at 4.8 V. '+(robot?'The stand releases at 1.25 s. Body motion drives the IMU. ':
      'The hip stays fixed and the IMU uses your inputs. ')+support+'Changing settings clears the current run.';
    fields.forEach(f=>f.update());
    initial=(robot?DeckRobot:DeckLeg)(plan.routing.fixture,settings).snapshot();
    const outputs=Object.values(plan.routing.gpio);
    open=plan.routing.fixture.motors.map(id=>!outputs.includes(plan.routing.servos.find(s=>s.id===id).input));
    $('sim-leg-mass').textContent=initial.massG.toFixed(2)+' g moving · '+
      (cell.checked?battery.instance.mass.grams+' g cell (measured, mechanical load only) · ':'')+
      settings.payloadG+(robot?' g of deck load included':' g of ankle load included');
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
  function feedback(s) {
    const height=s.groundMm.map(n=>n===null?'—':n.toFixed(2)).join(' / ');
    const raised=s.surfaces?.filter(name=>name!=='Floor').join(' + ');
    $('robot-ground').textContent=(raised||'Ground')+' · L / R '+height+' mm';
    $('robot-clearance').textContent='Clearance L / R '+s.clearanceMm.map(n=>n.toFixed(1)).join(' / ')+' mm';
    const trim=s.trimDeg;
    $('robot-trim').textContent='Roll correction '+(trim==null?'—':(trim>0?'+':'')+trim.toFixed(2)+'°');
    // History is sampled every 10 ms in the solver. Use the reviewed
    // snapshot's own timestamps, including after a pause or seek.
    const end=s.history.at(-1)?.[0];
    let band='',path='',drawing=false;
    for (const row of s.history) {
      const x=200-(end-row[0])/10;
      const [left,right,correction]=row.slice(-3);
      if (left>0 || right>0) band+='M'+(x-1)+' 0h1v26h-1Z';
      if (correction==null) {drawing=false;continue;}
      path+=(drawing?'L':'M')+x+' '+(13-6*Math.max(-2,Math.min(2,correction))).toFixed(2);
      drawing=true;
    }
    $('robot-raised').setAttribute('d',band);
    $('robot-correction').setAttribute('d',path);
  }
  function paint() {
    const s=current;
    const format=(n,unit)=>n===null?'—':n.toFixed(1)+unit;
    let state=s.held?(robot?'On stand':'Held until PWM starts'):s.released?'Released':open.some(Boolean)?'Open servo input':
      s.saturated?'Torque limited':s.command.some(a=>a===null)?'Waiting for pulses':'Driven';
    if (robot) {
      feedback(s);
      if (s.fallen) state='Fallen · '+state;
      $('robot-roll').textContent=format(s.attitude[0],'°');
      $('robot-pitch').textContent=format(s.attitude[1],'°');
      $('robot-height').textContent=format(s.position[2],' mm');
      $('robot-left').textContent=s.normal[0].toFixed(2)+' N';
      $('robot-right').textContent=s.normal[1].toFixed(2)+' N';
      $('robot-support').textContent=s.held?'Held':s.supportN.toFixed(2)+' N';
      $('robot-push').hidden=!s.push;
      $('robot-push').textContent=(s.push<0?'← ':'→ ')+Math.abs(s.push).toFixed(2)+' N';
      const speed=Number.isFinite(s.meanForwardMmS)?' · Mean '+format(s.meanForwardMmS,' mm/s'):'';
      $('leg-range').textContent='Forward '+format(-s.position[1],' mm')+speed+' · Slip L / R '+s.slip.map(n=>n.toFixed(1)).join(' / ')+' mm';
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
    toggle.disabled=whole.disabled=suspension.disabled=control.disabled=cell.disabled=active;
    gait.disabled=active || !!settings?.playback;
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
function DeckRobotProjection(svg,fixture,settings,terrain) {
  svg.replaceChildren();
  svg.setAttribute('viewBox','-180 -255 360 295');
  const cell=settings.cell!==false && fixture.cell?.instance;
  svg.setAttribute('aria-label','DUO robot with two articulated legs and floor'+(cell?', 18650 cell fitted':''));
  function line(color,width) {
    const node=document.createElementNS('http://www.w3.org/2000/svg','path');
    for (const [k,v] of Object.entries({stroke:color,'stroke-width':width,'stroke-linecap':'round',fill:'none'}))
      node.setAttribute(k,v);
    svg.append(node);
    return points=>node.setAttribute('d',points.map((p,i)=>p?(points[i-1]?'L':'M')+p.join(','):'').join(''));
  }
  line('currentColor',1)([[-180,0],[180,0]]);
  const field=terrain?.objects.some(o=>o.kind==='ramp') && DeckTerrain(terrain);
  const profile=field && line('#60cbbc',2);
  // The projection follows the hips in Y. Keep the floor ticks fixed to
  // the world so the fallback shows the same travel as the 3D grid.
  const ticks=Array.from({length:25},()=>line('currentColor',1));
  const hips=line('#748aa0',17), deck=line('#337d98',25), sensor=line('#57ceae',10);
  // The rounded ends add one radius each to the 65 mm cell silhouette.
  const sleeve=cell && line('#8d68b3',18);
  const axis=cell && DeckPhysical.axes(cell.rotation)[0];
  const ends=cell && [-23.5,23.5].map(d=>cell.position.map((v,i)=>v+d*axis[i]));
  const load=line('#dca137',12);
  const legs=fixture.ankles.map(()=>[line('#e7692b',8),line('#4487b0',8),line('#738297',14),line('#dca137',6)]);
  return s=>{
    const [x,y,z,w]=s.quaternion;
    const offset=s.position[1],first=Math.round(offset/40)-12;
    if (profile) {
      // Cut through the terrain along the current line of travel. Project
      // world Y with the same factor as the floor ticks and moving feet.
      const lateral=Math.max(-30,Math.min(30,s.position[0]));
      const points=[];
      for (let u=-180;u<=180;u+=2) {
        const height=field.surface(s.position[0],offset+(u-lateral)/.39).height;
        if (height>0) points.push([u,-height]);
        else if (points.at(-1)) points.push([u,0],null);
      }
      profile(points);
    }
    ticks.forEach((draw,i)=>{
      const station=first+i,at=.39*(station*40-offset);
      draw([[at,0],[at,station%5===0?10:5]]);
    });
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
    if (cell) sleeve(ends.map(p=>project(...p)));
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

// DUO closes its own four-bar loops. Convert each solved group into the
// same absolute assembly-space positions and basis columns as other rigs.
function DeckLegPoses(fixture,s) {
  const {unit,turn,add,sub,rotate}=DeckRigid();
  const poses=[];
  for (const {pivot,axis,stages,members} of fixture.groups) {
    const a=s.angle[axis]*Math.PI/180;
    const basis=pivot?unit.map(v=>turn(v,axis%3===2?1:0,Math.cos(a),Math.sin(a))):unit;
    const shift=s.shifts[stages];
    for (const {instance:{id,position}} of members) {
      const point=pivot?add(pivot,rotate(basis,sub(position,pivot))):position;
      poses.push({id,position:add(point,shift),basis});
    }
  }
  return poses;
}

async function DeckLegAssembly(fixture,settings={},terrain,surface) {
  const robot=fixture.side==='robot',source='robot-duo';
  // The full published model knows which inserts stay in the seat when
  // lifting the deck. A personal fixture must use its recorded bodies.
  if ((robot || fixture.personal) && typeof modelCatalog==='undefined') await DeckModules.loadModels();
  let resolved;
  const cell=settings.cell!==false && fixture.cell?.instance;
  if (fixture.personal) {
    const bodies=fixture.groups.flatMap(g=>g.members.map(m=>m.instance));
    if (cell) bodies.push(cell);
    const cover=robot?DeckCatalog.duoCover(bodies):null;
    resolved=DeckCatalog.snapshot({source,model:source,bodies,cover});
  } else if (robot) {
    const model=modelCatalog[source];
    resolved=DeckCatalog.resolveModel(cell?{...model,instances:[...model.instances,cell]}:model);
  } else resolved={sourceId:source,model:{id:source},layers:fixture.groups.flatMap(g=>g.members)};
  if (cell) resolved.cover.parts.push(cell.id);
  const mounted=await DeckRobotAssembly(resolved,surface);
  const {group,scene}=mounted;
  const overlays={terrain,payload:robot,grid:robot?{step:20,span:200}:{step:10,span:100}};
  function frame(s,mode) {
    scene.frame(DeckLegPoses(fixture,s),mode);
    const world=(x,y,z)=>new THREE.Vector3(x,y,z).applyQuaternion(group.quaternion).add(group.position);
    if (robot) {
      group.quaternion.fromArray(s.quaternion);
      group.position.fromArray(s.position).sub(new THREE.Vector3(...fixture.hips).applyQuaternion(group.quaternion));
    }
    const expanded=mode==='explode';
    return {
      focus:robot?world(0,0,106):new THREE.Vector3(fixture.side==='left'?-20:20,-7,85),
      width:expanded?470:robot?316:205,height:expanded?555:mode==='lid'?400:robot?285:249,distance:400,
      collisions:s.collisions,floorZ:robot?0:settings.floor?-settings.gapMm:null,
      load:robot && settings.payloadG?{position:world(settings.offsetMm,0,215),orientation:group.quaternion}:null
    };
  }
  return {...mounted,frame,overlays};
}

function DeckLegScene($,selection) {
  const box=$('leg-scene'),svg=$('leg-projection'),caption=$('leg-caption');
  let surface,side,state;
  function configure(fixture,settings,terrain) {
    surface?.dispose();
    const robot=fixture.side==='robot';
    const angle=robot ? -1.1 : fixture.side==='left' ? .56-Math.PI : -.56;
    const home={angle,elevation:.16,zoom:1};
    if (side!==fixture.side) state={...home};
    side=fixture.side;
    const project=(robot?DeckRobotProjection:DeckLegProjection)(svg,fixture,settings,terrain);
    svg.style.display='';
    caption.textContent=robot?'DUO · Schematic':'Side / front';
    surface=DeckRobotView({
      box,svg,caption,selection,home,state,project,cover:robot?'deck':'',
      explode:$('leg-explode'),reset:$('leg-reset'),lid:$('leg-deck'),
      available:()=>!$('leg-stage').hidden,
      prepare:()=>window.WebGL2RenderingContext?DeckModules.load(DeckModules.geometry):null,
      build:surface=>DeckLegAssembly(fixture,settings,terrain,surface),
      label:robot?'DUO robot in 3D':'DUO '+side+' leg in 3D',
      caption3D:'Drag to rotate · Scroll to zoom',caption2D:()=>'Schematic · 3D unavailable'
    });
    return surface.ready;
  }
  return {configure,dispose(){surface?.dispose();surface=state=side=null;},draw(s){surface?.draw(s);}};
}
