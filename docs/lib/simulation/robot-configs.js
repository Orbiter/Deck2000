'use strict';

// Reference assemblies are presets, never evidence of a connected device.
// Each capture creates ordinary, editable joints in the personal snapshot.
// The wiring planners still verify active parts, pins, supplies and fuses.
const DeckRobotConfigs=(()=>{
  const bySource=new Map(),byMode=new Map();
  function freeze(o) {
    if (o && typeof o==='object' && !Object.isFrozen(o)) {
      Object.values(o).forEach(freeze);
      Object.freeze(o);
    }
    return o;
  }
  function define(source,config) {
    const record=freeze({source,...config});
    if (bySource.has(source) || record.mode && byMode.has(record.mode))
      throw Error('Duplicate robot configuration '+source);
    bySource.set(source,record);
    if (record.mode) byMode.set(record.mode,record);
    return record;
  }
  const get=source=>bySource.get(source);
  const forMode=mode=>byMode.get(mode);
  const duo=define('robot-duo',{
    mode:'duo',controller:'electronics_raspberry_pi_pico2',outputs:[6,7,8,9,10,11],
    defaults:{cycles:1,scale:.25},
    program:routing=>routing?.guard?
      {...DeckDuoProgram,source:DeckDuoProgram.guardSource,inputs:DeckDuoProgram.inputs+'-guard'}:DeckDuoProgram,
    servo(body) {
      const fixture=Object.values(DeckLegFixtures).find(f=>f.motors.includes(body));
      if (fixture) return {gain:fixture.gains[fixture.motors.indexOf(body)],minDeg:-25,maxDeg:25};
    }
  });
  const stride=define('robot-stride',{
    mode:'stride',controller:'electronics_arduino_nano_v3',outputs:[2,3,4,5,6,7,8,9],mobile:'stride',
    legs:['front-left','front-right','rear-left','rear-right'],
    servo:body=>({gain:body.includes('-right-')?-10:10,minDeg:-25,maxDeg:25}),
    joints({horn,fixed}) {
      for (const leg of this.legs) {
        horn(leg+'-hip',leg+'-hip-horn',leg+'-link','X');
        fixed(leg+'-knee',leg+'-link');
        horn(leg+'-knee',leg+'-knee-horn',leg+'-lever','X');
      }
    }
  });
  const pip=define('chick',{
    mobile:'pip',
    // The first three hinges are the pan, nod and jaw servos in harness order.
    hinges:[
      {child:'neck-yoke',driver:'pan',axis:'Z',pivot:[0,19,90.9],limits:[-25,25]},
      {child:'head-shell',driver:'neck-tilt',axis:'X',pivot:[0,17,114],limits:[-12,12]},
      {child:'beak-jaw',driver:'head-jaw',axis:'X',pivot:[0,-25,121.8],limits:[0,14]},
      {child:'cam',driver:'drive',axis:'Y',pivot:[0,-6.5,27]}
    ],
    joints({instances,turn,fixed}) {
      for (const {child,driver,axis,pivot} of this.hinges) turn(child,driver,axis,pivot);
      for (const {id} of instances) {
        if (this.hinges.some(h=>h.child===id)) continue;
        const parent=id.startsWith('beak-')?'beak-jaw':id.startsWith('head-')?'head-shell':
          id.startsWith('neck-')?'neck-yoke':null;
        if (parent) fixed(id,parent);
      }
    }
  });
  const axes=freeze(pip.hinges.filter(h=>h.limits));
  define('robot-pan-tilt',{
    channels:['pan','tilt'],
    joints({instances,turn,fixed}) {
      const tilted=new Set(['tilt-horn','pivot','pivot-nut','camera']);
      const base=new Set(['base','pan','left','right']);
      for (const {id} of instances) {
        if (base.has(id)) continue;
        if (id==='deck') turn(id,'pan','Z',[0,0,28.9]);
        else if (id==='cradle') turn(id,'tilt','X',[-27.1,0,68]);
        else fixed(id,tilted.has(id)?'cradle':'deck');
      }
    }
  });
  define('robot-twin-gripper',{
    channels:['servo-a','servo-b'],sweep:[1375,1625],
    joints({horn}) {
      horn('servo-a','horn-a','claw-a','Z');
      horn('servo-b','horn-b','claw-b','Z',-90);
    }
  });

  function rover(source,mass,gear) {
    define(source,{mobile:'rover',rover:{mass,...gear},
      joints({bodies,turn,fixed}) {
        const {axles,rim,motor}=this.rover;
        if (rim) for (const axle of axles) for (const side of ['left','right']) {
          const key=axle+side;
          fixed(key+'-tire',key+'-rim');
        }
        for (const b of bodies.filter(b=>b.helper===motor)) {
          const wheel=bodies.find(w=>w.id===b.id.replace(/-motor$/,rim?'-rim':'-wheel'));
          if (wheel) turn(wheel.id,b.id,'X',wheel.position);
        }
      }
    });
  }
  const tt={motor:'motor_tt_dual_shaft',volts:3,axles:[''],wheel:'wheel_tt_065',ground:-8};
  rover('rat01',450,tt);
  rover('rat01-sprint',300,tt);
  rover('rat01-mini',240,{motor:'motor_n20',volts:6,axles:['front-','rear-'],rim:true,wheel:'tire_sport_048_048_014',ground:-4});

  function populate(assembly,instances) {
    const {source,bodies,joints}=assembly;
    const fixed=(child,parent)=>joints.push({child,parent,kind:'fixed'});
    function turn(child,driver,axis,pivot,travel=90) {
      joints.push({child,parent:driver,kind:'revolute',pivot:[...pivot],axis,driver,travel});
    }
    function horn(driver,id,child,axis,travel) {
      const bearing=bodies.find(b=>b.id===id);
      if (!bearing) throw Error('Missing reference horn '+id+'.');
      turn(child,driver,axis,bearing.position,travel);
      fixed(id,child);
    }
    get(source)?.joints?.({instances,bodies,turn,horn,fixed});
  }
  // An attached model selects a dedicated bench only when its required
  // controller and outputs are present. All other builds use their wiring.
  function dedicated(source,parts) {
    const config=get(source);
    if (!config?.mode) return;
    const count=id=>parts.filter(p=>p.definition===id).length;
    if (count(config.controller)===1 && count('motor_sg90')===config.outputs.length) return config;
  }
  function drive(routing,id) {
    if (routing.pip) {
      const axis=axes[routing.pip.axes.indexOf(id)];
      if (axis) return {gain:10,minDeg:axis.limits[0],maxDeg:axis.limits[1]};
    }
    // A personal circuit may rename an instance independently of its body.
    const body=routing.mechanism?.bindings.find(b=>b.device===id)?.body??id;
    return forMode(routing.mode)?.servo(body);
  }
  function mobile(plan,assembly) {
    const r=plan.routing;
    if (r.pip) return pip.mobile;
    const preset=get(assembly?.source);
    if (preset?.mode===plan.mode && preset?.mobile) return preset.mobile;
    if (r.dc?.rover && (assembly || r.terrain)) return 'rover';
  }
  // The saved rig supplies defaults. An explicit temporary override, even
  // disabling mechanics, takes priority without changing the saved design.
  function options(settings) {
    if (!settings.duo) return settings;
    const {leg,cycles,scale}=settings.duo;
    return {leg,cycles,scale,...settings};
  }
  return Object.freeze({get,forMode,options,duo,stride,pip,axes,populate,dedicated,drive,mobile});
})();
