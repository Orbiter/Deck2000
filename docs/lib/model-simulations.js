'use strict';

// Model-local configuration IDs are independent of titles, preview artwork
// and the order of the circuit gallery. Reading this inventory needs no
// meshes, controller runtimes, storage or DOM. Only shipped data is registered.
const DeckModelSimulations=(()=>{
  const registry=new Map(),owners=new Map();
  function freeze(value) {
    if (value && typeof value==='object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const mechanics=freeze({id:'mechanics',label:'Mechanical tests',kind:'mechanics'});
  const controller=(id,label,template,settings={})=>({id,label,kind:'controller',template,...settings});
  function define(source,primary,alternatives=[]) {
    const configurations=[primary,...alternatives,mechanics];
    if (registry.has(source) || new Set(configurations.map(c=>c.id)).size!==configurations.length)
      throw Error('Duplicate model simulation configuration for '+source+'.');
    for (const {template} of configurations) if (template) {
      if (owners.has(template) && owners.get(template)!==source)
        throw Error('Ambiguous base assembly for '+template+'.');
      owners.set(template,source);
    }
    registry.set(source,freeze({source,defaultId:primary.id,configurations}));
  }

  define('robot-duo',controller('walking','Walking robot','robot-duo',{duo:{}}),[
    controller('free-standing','Free-standing walking','robot-duo',{duo:{leg:{support:'free',pushN:0}}}),
    controller('fast-walk','Fast walk on a flat floor','robot-duo',{duo:{scale:1,leg:{highStep:false}},floor:'flat'}),
    controller('obstacle-stop','Distance sensor stop','simulation-duo-obstacle',{duo:{}}),
    controller('center','Center all six servos','robot-duo',{duo:{scale:0,leg:{pushN:0}}}),
    controller('balance','Balance after a push from the right','robot-duo',{duo:{leg:{support:'free',pushN:-.05}}})
  ]);
  define('robot-stride',controller('walking','Eight-servo walking','robot-stride'));
  define('chick',controller('hop','PIP hopping chick','chick'));
  define('robot-twin-gripper',controller('grip','Mirrored jaws','simulation-twin-gripper'));
  define('robot-pan-tilt',controller('pan-tilt','Pan and tilt','simulation-pan-tilt'),[
    controller('supply-sag','Servo supply sag','simulation-servo-sag')
  ]);
  for (const [source,template,board,requires] of [
    ['rat01','simulation-rover-rat','Pico 2',['lid-display','front-lidar','rear-lidar']],
    ['rat01-mini','simulation-rover-mini','Pico 2',['shell-display']],
    ['rat01-sprint','simulation-rover-sprint','Nano V3',['lid-display']]
  ]) {
    const alternatives=[controller('sonar-stop',board+' · Ultrasonic stop',template)];
    if (source==='rat01-sprint')
      alternatives.push(controller('push','Nano V3 · Push a ball',template,{scene:'push'}));
    define(source,controller('drive','ESP32-S3 · Rover drive',source,{requires}),alternatives);
  }

  // Accept a resolved workspace assembly or a stored model record. A
  // personal model's own ID must never replace its catalog source.
  function describe({model,sourceId,source=sourceId??model?.id,build}) {
    if (typeof source!=='string') source='';
    const entry=registry.get(source);
    if (!entry) return freeze({source,defaultId:mechanics.id,configurations:[mechanics]});
    const options=String(build||'').split('&');
    const instances=model?.instances;
    if (options.includes('driver=l9110s') || instances?.some(p=>p.helper==='electronics_l9110s'))
      return freeze({source,defaultId:mechanics.id,configurations:[mechanics],
        reason:'The L9110S build needs different motor wiring. The supplied setup uses DRV8833 drivers.'});
    // The alternate rover experiments replace the controller. Never
    // substitute one automatically when the stock display or LiDAR is absent.
    const configurations=entry.configurations.filter(c=>!c.requires || (
      !options.includes('panel=blank') && !options.some(key=>/^lidar=(front|rear|none)$/.test(key)) &&
      (!instances || c.requires.every(id=>instances.some(p=>p.id===id)))));
    if (configurations.length!==entry.configurations.length)
      return freeze({source,defaultId:mechanics.id,configurations,
        reason:'The stock circuit needs the original display and sensors. Choose a different experiment or review the wiring.'});
    return entry;
  }
  function select(record,id) {
    const entry=describe(record);
    const selected=entry.configurations.find(c=>c.id===(id===undefined?entry.defaultId:id));
    if (!selected) throw Error(entry.reason||'Unknown simulation configuration for this model.');
    return selected;
  }
  // Standalone robot templates need their original assembly before a
  // personal build can be checked for lost assignments.
  function sourceForTemplate(id) {
    if (!owners.has(id)) throw Error('Unknown model simulation template.');
    return owners.get(id);
  }
  return Object.freeze({sources:Object.freeze([...registry.keys()]),describe,select,sourceForTemplate});
})();
