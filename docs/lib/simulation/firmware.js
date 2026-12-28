'use strict';

// The catalog selects a trusted backend. A circuit or a saved assignment
// supplies data, never a script URL, a processor or a list of dependencies.
const DeckFirmware=(()=>{
  const profile=mode=>DeckCapabilities.firmware(mode);
  const supported=mode=>{
    const p=profile(mode);
    if (!p) throw Error('Unsupported firmware target.');
    return p;
  };
  const ready=mode=>!profile(mode)?.python || DeckMicroPython.ready();
  const load=mode=>supported(mode).python?DeckMicroPython.load():Promise.resolve();
  function label(mode,edited=false) {
    const p=profile(mode);
    if (edited && p && !p.component && !p.python) return 'Arduino subset · simulation bytecode';
    return p?.runtime;
  }
  function compile(mode,source) {
    const p=supported(mode);
    return p.python?DeckMicroPython.compile(p,source):DeckCompile(source,p.duo?.kind??mode,!!p.duo);
  }
  function revisionInputs(mode) {
    // Preserve the published studio-1 fingerprints for unchanged programs.
    return supported(mode).python?[DeckMicroPython.checkDuo]:
      [DeckCompile,DeckSketch,DeckSketchCPU,DeckNetwork,DeckController,DeckMotionRun];
  }

  // The firmware family supplies the compiler or interpreter. Specialized
  // rigs can substitute a board harness without replacing that runtime.
  function components(processor) {
    return {library:[...DeckDeviceLibrary(),...DeckEnvironmentLibrary()],run:DeckComponentRun,processor};
  }
  const backends={
    arduino(p,edited) {
      const session=components(DeckArduinoProgram);
      session.library.push(DeckBMP085,DeckSketch);
      if (!edited) session.library.push(DeckCompile);
      if (p.ledc) session.library.push(DeckLEDC);
      if (p.softwarePWM || p.mode==='nano') session.library.push(DeckSoftPWM);
      return session;
    },
    micropython(p) {
      if (!p.component) throw Error('Unsupported MicroPython bench.');
      const session=components(DeckPicoProgram);
      session.library.push(DeckLoadMicroPython,DeckPythonSession);
      session.library.push(DeckPicoInterfaces);
      return session;
    },
    avr({mode},edited) {
      return {library:edited?[DeckPower,DeckTransient,DeckSketch]:[DeckPower,DeckTransient],
        run:mode==='motion'?DeckMotionRun:DeckNetwork,processor:edited?DeckSketchCPU:DeckAvr};
    },
    'arduino-api'({mode},edited) {
      const session={library:[DeckPower],run:DeckController,processor:DeckMPU6050};
      if (mode===DeckRobotConfigs.stride.mode) session.library.push(...DeckDynamicsLibrary());
      else if (mode!=='imu') throw Error('Unsupported Arduino bench.');
      if (edited) session.library.push(DeckSketch);
      return session;
    }
  };
  function program(mode,routing) {
    const p=profile(mode);
    if (!p) return;
    const image=p.component?{id:mode,inputs:'components-v4-'+mode,clockHz:p.clockHz,source:routing?.source}:
      DeckRobotConfigs.forMode(mode)?.program?.(routing,p)??DeckNanoPrograms[mode];
    return p.python?{...image,adapter:DeckMachineAdapter}:image;
  }
  function worker(mode,edited=false) {
    const p=profile(mode);
    const target={mode,edited,matrix:!!p?.matrix,python:!!p?.python,component:!!p?.component,duo:p?.duo,
      softwarePWM:!!p?.softwarePWM,ledc:!!p?.ledc};
    if (!p) {
      if (edited) throw Error('This test cannot run a program.');
      if (mode==='fixture') return {target,library:[DeckSerialInput,DeckOperatingInput,DeckDeviceInput,DeckDeviceSet],run:DeckFixtureRun};
      if (mode==='bench') return {target,library:[DeckPower,DeckTransient,DeckOperatingInput,DeckTrackSplit,DeckSetTrack],run:DeckNetwork};
      throw Error('Unsupported simulation target.');
    }
    if (!ready(mode)) throw Error('Load the offline MicroPython runtime before running.');
    if (p.duo) {
      const library=[DeckPower,...DeckEnvironmentLibrary(),DeckDrive,DeckGroupLoad,DeckLeg,DeckRobotIMU,DeckRobot];
      const image=program(mode);
      if (p.python) library.push(DeckDuoSource,DeckLoadMicroPython,DeckPythonSession);
      else {
        library.push(DeckSketch,DeckDuoArduino,DeckPwmBank);
        if (!edited) Object.assign(image,compile(mode,image.source));
      }
      return {target,library,image,run:DeckDuo,processor:DeckMPU6050};
    }
    return {target,...backends[p.backend](p,edited),image:program(mode)};
  }
  return Object.freeze({program,worker,compile,revisionInputs,ready,load,label});
})();

// This check runs inside the worker for live runs, replay and calibration.
// Only the shipped Python adapter is executable, even for an edited program.
function DeckFirmwareImage(target,image,routing,edited) {
  const matches=(routing.mode??'motion')===target.mode && target.edited===!!edited &&
    (!target.duo || target.duo.id===routing.duo?.id && target.duo.mode===routing.duo.mode &&
      target.duo.port===routing.duo.port && target.duo.bridge===routing.duo.bridge &&
      target.duo.outputs.every((pin,i)=>pin===routing.duo.outputs?.[i]) &&
      target.duo.wire.every((pin,i)=>pin===routing.duo.wire?.[i])) &&
    (!target.component || routing.python===target.python && routing.softwarePWM===target.softwarePWM);
  if (!matches || edited && (edited.custom!==true || edited.id!==target.mode ||
      (target.python?typeof edited.source!=='string':edited.runtime!=='deck-ino' || !Array.isArray(edited.instructions))))
    throw Error('The firmware target changed. Rebuild the program for this circuit.');
  if (!edited) return image;
  if (routing.leg?.playback) throw Error('Choose live feedback to run an edited controller.');
  return target.python?{...image,custom:true,source:edited.source}:edited;
}
