'use strict';

// One explicit, replaceable recording per personal design. Rebuild nets on
// replay and never accept executable code or memory images from the VFS.
const DeckRecording = (() => {
  function inputs(circuit,state,plan,fault) {
    const program = plan.program || DeckSimulation.program(plan.mode,plan.routing);
    return {circuit,state,behaviorVersion:1,mode:plan.mode,controller:plan.controller||null,
      program:program ? {source:program.source,revision:program.inputs,...(program.path?{path:program.path}:{})} : null,
      options:plan.options||{},fault};
  }
  function validate(project,id) {
    const {snapshot,run} = project;
    if (project.version!==1 || project.kind!=='simulation' || snapshot?.circuit?.id!==id ||
        !Number.isFinite(project.saved) || !Array.isArray(run?.actions) || run.actions.length>4096 ||
        !(Number.isFinite(run.now) && run.now>=0 && run.now<=Number.MAX_SAFE_INTEGER/1e6))
      throw Error('Invalid simulation recording.');
    const matrix = ['matrix','chain'].includes(snapshot.mode);
    if (matrix ? run.now>.5 || run.actions.length : !Number.isInteger(run.now))
      throw Error('Invalid run duration.');
    if (snapshot.options?.activeLow!==undefined && typeof snapshot.options.activeLow!=='boolean')
      throw Error('Invalid relay polarity.');
    if (snapshot.options?.worldVersion!==undefined &&
        (snapshot.options.worldVersion!==1 || !DeckWorldValid(snapshot.options.environment)))
      throw Error('Invalid environment recording.');
    if (snapshot.options?.terrain!==undefined && (snapshot.options.worldVersion!==1 || !DeckTerrainValid(snapshot.options.terrain)))
      throw Error('Invalid physical world in recording.');
    if (snapshot.options?.dcVersion!==undefined) {
      if (snapshot.options.dcVersion!==1 || !DeckBehaviors.component(snapshot.mode))
        throw Error('Invalid drivetrain recording.');
      DeckDCSettings.validate(snapshot.options.drivetrain);
    }
    if (snapshot.options?.powerVersion!==undefined || snapshot.options?.power!==undefined) {
      DeckPowerSettings.validate(snapshot.options.power===undefined?{}:snapshot.options.power,snapshot.circuit.instances);
      const feedback=snapshot.options.power?.sources?.some(s=>s.feedback);
      if (snapshot.options.powerVersion!==(feedback?2:1)) throw Error('Invalid power model revision.');
    }
    if (snapshot.options?.mobileVersion!==undefined || snapshot.options?.mobile!==undefined) {
      if (snapshot.options.mobileVersion!==1 || !DeckMobileValid(snapshot.options.mobile))
        throw Error('Invalid robot conditions.');
    }
    const drives=snapshot.options?.drives;
    if (drives!==undefined) {
      if (snapshot.options.driveVersion!==1 || !Array.isArray(drives) ||
          new Set(drives.map(d=>d?.id)).size!==drives.length ||
          drives.some(d=>!snapshot.circuit.instances?.some(p=>['motor_sg90','motor_rds3218'].includes(p.definition) && p.id===d?.id)))
        throw Error('Invalid servo calibration in recording.');
      drives.forEach(DeckServoSettings.validate);
    }
    const robot=snapshot.mode==='duo' && snapshot.options?.leg?.side==='robot';
    if (snapshot.mode==='duo') {
      const o=snapshot.options;
      // Runs saved before the wear controls can still be opened and
      // replaced. The program fingerprint gates actual replay.
      const leg=o?.leg && {lossPct:0,playDeg:0,...o.leg};
      if (!o || ![1,2,3,4].includes(o.cycles) || ![0,.25,.5,.75,1].includes(o.scale) ||
          typeof o.failure!=='string' || typeof snapshot.fault!=='boolean' ||
          (o.leg!==undefined && !(robot?DeckRobotSettings:DeckLegSettings).valid(leg)) || (robot && o.leg.playback && (o.cycles!==1 || o.scale!==.25)) ||
          run.now>(robot?16200:o.leg?15400:15000))
        throw Error('Invalid DUO recording.');
    }
    let last = 0;
    for (const action of run.actions) {
      const ms = snapshot.mode==='motion'?action:action?.ms;
      const value=action?.value;
      const valid=value?.serial!==undefined?
        DeckBehaviors.component(snapshot.mode) && !DeckBehaviors.python(snapshot.mode) && Object.keys(value).length===1 &&
          DeckSerialInput(value.serial):snapshot.mode==='motion' ||
        DeckBehaviors.component(snapshot.mode) && value?.io!==undefined &&
          DeckPeripheralInput(value.io,snapshot.circuit.instances) ||
        snapshot.options?.dcVersion===1 && value?.dc!==undefined &&
          (value.dc?.steer===undefined || DeckBehaviors.component(snapshot.mode) && !DeckBehaviors.python(snapshot.mode) && snapshot.options.stopAtRange) &&
          DeckDCInput(snapshot.options.drivetrain,value.dc) ||
        (DeckBehaviors.component(snapshot.mode) || snapshot.mode==='duo') && snapshot.options?.worldVersion===1 &&
          value?.world!==undefined && DeckWorldValid(value.world) ||
        DeckBehaviors.component(snapshot.mode) && typeof value?.id==='string' &&
          snapshot.circuit.instances?.some(p=>p.id===value.id &&
            (p.definition==='electronics_hc_sr501' && value.motion===true ||
             p.definition==='electronics_mpu6050_gy521_compact' && Array.isArray(value.gyro) &&
             value.gyro.length===3 && value.gyro.every(n=>Number.isFinite(n) && Math.abs(n)<=250))) ||
        snapshot.mode==='fixture' && Array.isArray(value?.touch) && Object.keys(value).length===1 &&
          value.touch.length===2 && value.touch.every(n=>Number.isInteger(n) && n>=0 && n<=100) &&
          snapshot.circuit.instances?.some(p=>['hdmi','dsi'].includes(DeckBehaviors.device(1,p.definition)?.kind)) ||
        snapshot.mode==='bench' && [true,false,null].includes(value) ||
        snapshot.mode==='stride' && ['1','4','x'].includes(value) ||
        robot && [-1,1].includes(value) ||
        !robot && snapshot.mode==='duo' && Array.isArray(value) && value.length===3 &&
          value.every((n,i)=>Number.isFinite(n) && Math.abs(n)<=(i===2?150:30)) ||
        snapshot.mode==='imu' && Array.isArray(value) && value.length===3 &&
          value.every(n=>Number.isFinite(n) && Math.abs(n)<=250);
      if (!Number.isInteger(ms) || ms<last || ms>run.now || !valid)
        throw Error('Invalid simulation input.');
      last = ms;
    }
  }
  function open(vfs,id) {
    if (!/^design-[a-f0-9]{32}$/.test(id)) throw Error('Invalid simulation design ID.');
    const dir = '/user_simulations/'+id+'/', path = dir+'project.json';
    const fs = vfs.fileSystem;
    let original, loaded = false;
    async function read() {
      try { original = await fs.readFile(path); }
      catch (error) { if (error.code!=='ENOENT') throw error; }
      const project = original ? JSON.parse(new TextDecoder().decode(original.bytes)) : null;
      if (original) validate(project,id);
      loaded = true;
      return project;
    }
    async function save(snapshot,run) {
      if (!loaded) throw Error('Recording storage unavailable.');
      const project = {version:1,kind:'simulation',saved:Date.now(),snapshot,run};
      validate(project,id);
      await vfs.mkdir(dir);
      const text = JSON.stringify(project,null,2)+'\n';
      const mtime = await fs.write(path,text,{returnMtime:true,...(original?{expectedFile:original}:{exclusive:true})});
      original = {mtime,bytes:new TextEncoder().encode(text),fileId:original?.fileId};
      return project;
    }
    return {read,save};
  }
  return {open,inputs,validate};
})();
