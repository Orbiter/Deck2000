'use strict';

// One entry point for local changes and the generated-site checks. Each
// suite has its own global scope, just like reopening a file:// page.
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const options=new Set(process.argv.slice(2));
for (const flag of options) {
  if (!['--browser','--full'].includes(flag)) throw Error('Unknown editor check option '+flag);
}
function check(name,...flags) {
  const script=path.join(__dirname,'check_'+name+'.cjs');
  execFileSync(process.execPath,[script,...flags],{stdio:'inherit'});
}

const browser=options.has('--browser')?['--browser']:[];
const full=options.has('--full')?['--full']:[];
check('architecture');
check('model_workspace');
check('model_mechanics');
check('model_playback');
check('model_dynamics');
check('model_sync');
check('robot_view');
check('model_simulations');
check('model_electronics');
check('model_recovery');
check('generators');
check('configurator');
check('axial_resistor');
check('potentiometer');
check('editor_parity');
check('circuit_workspace');
check('designs',...full,...browser);
check('infrastructure');
check('workspace',...(browser.length?[]:['--logic']));
check('programs');
check('templates',...full);
check('workbench',...full,...browser);
