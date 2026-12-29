'use strict';

// One ordered inventory for My Circuits, Code Studio and the offline checks.
// The controller interpreter and catalog geometry remain separate lazy loads.
const DeckModules=(()=>{
  const paths=names=>Object.freeze(names.map(name=>'lib/simulation/'+name));
  // Put providers before their consumers, including references inside
  // functions. Headless runs use the complete engine without view scripts.
  const engine=paths([
    'physical','rigid','collisions','shapes','channels','environment','nano-program','duo-leg','duo-program',
    'avr','electrical','network','power','esp32','esp8266','mpu6050','peripherals','sensors','sketch',
    'machine-adapter','python-session','workers','arduino','micropython','runtime','instruments',
    'robot-configs','mechanism','mobile','drivetrain','servos','controller','leg','robot','duo-arduino','duo','devices',
    'breadboard','fixtures','interface-plan','interface-programs','sensor-programs','dc-plan','dc-programs',
    'components','duo-plan','debug','firmware','behaviors','engine',
    'source','experiment','recording','measurements','study','tolerance','optimization','twin','projects'
  ]);
  const editor=paths([
    'power-view','electrical-view','operating-view','interface-view','mobile-view','dc-view','environment-view',
    'joint-fields','robot-view','mechanism-view','leg-view','servo-view','channel-view','study-view','tolerance-view','optimization-view','debug-view','sync','program-session','program-view','deployment','hardware','hardware-checks','hardware-check-view','hardware-view','raw-repl','pico','pico-view','pi-deployment','pi-view','firmware-build','firmware-build-view','esp-image','esp-loader','esp-view','nano-loader','nano-view','flash-view','deployment-view','program-workspace','panel'
  ]);
  const geometry=Object.freeze(['lib/three.min','lib/assembly','lib/catalog']);
  const models=Object.freeze([...geometry,'lib/mechanics','parts/catalog','components/catalog','models/catalog']);
  const python='lib/simulation/vendor/micropython';
  const load=names=>DeckResources.scripts(names.map(name=>name+'.js'));
  return Object.freeze({engine,editor,geometry,models,python,load,
    simulator:()=>load([...engine,...editor]),loadModels:()=>load(models)});
})();
if (typeof module!=='undefined') module.exports=DeckModules;
