'use strict';

// One clock per mounted model, shared by card shortcuts and the workspace.
// A source samples an absolute time in ms. No pose is integrated from the
// last rendered frame, so seeking and pausing need no simulation history.
const DeckModelPlayback = (() => {
  function preset(id) {
    switch (id) {
      case 'robot-stride': return {label:'Walk',motion:strideMotion,period:1600,ramp:450};
      case 'robot-duo': return {label:'Walk',motion:duoMotion,period:3200,ramp:800};
      case 'feetech-st3215': return {label:'Swing',motion:feetechJointMotion,period:3600};
      case 'robot-twin-gripper': return {label:'Grip',motion:twinGripperMotion,period:3200};
    }
  }

  // These are demonstration ranges only. They are never supplied to a
  // simulation as measured mechanical stops or safe electrical limits.
  function previewRange(id,joint) {
    if (joint.kind!=='revolute') return;
    if (id==='robot-twin-gripper' && ['claw-a','claw-b'].includes(joint.child))
      return [-twinGripDegrees,twinGripDegrees];
    if (id==='chick') return DeckRobotConfigs.pip.hinges.find(h=>
      h.child===joint.child && h.driver===joint.driver)?.limits;
    if (id==='robot-stride') {
      const {minDeg,maxDeg}=DeckRobotConfigs.stride.servo(joint.driver);
      return [minDeg,maxDeg];
    }
  }

  function problem({model,sourceId,describe}) {
    for (const original of modelCatalog[sourceId].instances) {
      const current=describe(original.id)?.instance;
      if (!current) return 'Missing component “'+original.id+'”.';
      if (!DeckCatalog.sameGeometry(current,original)) return 'Changed geometry on “'+original.id+'”.';
    }
    return model.mechanism ? incompatible({model,sourceId}) : '';
  }

  // A named demonstration encodes a particular linkage. An explicit edit
  // can retain that script only if the moving relationships still match.
  function incompatible({model,sourceId}) {
    if (typeof DeckRobotConfigs==='undefined') return 'Open the model to review its edited joints.';
    const original={source:sourceId,bodies:model.instances,joints:[]};
    DeckRobotConfigs.populate(original,modelCatalog[sourceId].instances);
    const proposed=new Map(DeckMechanism.validateModel(model).map(j=>[j.child,j]));
    for (const ref of original.joints) {
      const current=proposed.get(ref.child);
      const span=previewRange(sourceId,ref);
      const restricted=current?.limits && (!span || current.limits[0]>span[0] || current.limits[1]<span[1]);
      if (!current || ['kind','parent','driver','axis','travel'].some(k=>current[k]!==ref[k]) ||
          restricted || ref.pivot?.some((v,i)=>Math.abs(v-current.pivot[i])>1e-6))
        return 'The joint on “'+ref.child+'” differs from the demonstration.';
      proposed.delete(ref.child);
    }
    for (const j of proposed.values()) if (j.kind!=='fixed' || j.parent)
      return 'The demonstration does not drive the new linkage on “'+j.child+'”.';
    return '';
  }

  function demonstration(model,{label,period,ramp=0,motion}) {
    let pose;
    // The soft start is played once. Loop over a full stride after it.
    return {id:'demo',label,duration:ramp+period,loop:ramp,
      begin() { pose=motion(model); },
      sample(ms) {
        pose(ms/period,ramp ? Math.min(1,ms/ramp) : 1);
        model.followHardware();
      },
      end() { pose(0,0); model.followHardware(); pose=null; }
    };
  }

  function create(prepare,changed) {
    let sources=[],source,warning='',active=false,playing=false,time=0,speed=1;
    let frame,anchor,origin,advance;
    function anchorTime() {
      anchor=performance.now();
      origin=time;
    }
    function stop() {
      cancelAnimationFrame(frame);
      advance=null;
      frame=undefined;
      playing=false;
    }
    function sample(ms) {
      if (!active) {
        source.begin?.();
        active=true;
      }
      time=Math.min(source.duration,Math.max(0,ms));
      if (source.frameTime) time=source.frameTime(time);
      source.sample(time);
      changed();
    }
    // Playback and inspection transitions take turns on one frame queue.
    // A callback may replace itself (seek, reset, close) while sampling.
    function schedule(step,start) {
      const request=advance=now=>{
        if (request!==advance) return;
        step(now);
        if (request===advance) frame=requestAnimationFrame(request);
      };
      request(start);
    }
    function tick(now) {
      let next=origin+Math.max(0,now-anchor)*speed;
      const {duration,loop}=source;
      if (next>=duration) {
        if (loop==null) stop();
        else next=loop+(next-duration)%(duration-loop);
      }
      sample(next);
    }
    function end() {
      stop();
      if (active) source.end();
      active=false;
      time=0;
    }
    const clock={
      get sources() {return sources;},
      get source() {return source;},
      get warning() {return warning;},
      get playing() {return playing;},
      get active() {return active;},
      get time() {return time;},
      get speed() {return speed;},
      install(options,message='') {
        end();
        sources=options;
        source=options[0];
        warning=message;
        changed();
      },
      choose(id) {
        const next=sources.find(s=>s.id===id);
        if (!next || next===source) return;
        prepare();
        end();
        source=next;
        changed();
      },
      rate(value) {
        if (!(Number.isFinite(value) && value>0)) return;
        speed=value;
        anchorTime();
        changed();
      },
      seek(ms) {
        if (!source || !Number.isFinite(ms)) return;
        prepare();
        stop();
        sample(ms);
      },
      pause() {
        if (!playing) return;
        stop();
        changed();
      },
      play(id=source?.id) {
        clock.choose(id);
        if (!source || source.id!==id || playing) return;
        prepare();
        if (time>=source.duration) end();
        playing=true;
        anchorTime();
        schedule(tick,anchor);
      },
      transition(duration,apply) {
        // Keep the paused source, pose, speed and time for reassembly.
        clock.pause();
        clock.cancelTransition();
        const start=performance.now();
        schedule(now=>{
          const t=duration ? Math.min(1,Math.max(0,now-start)/duration) : 1;
          if (t===1) stop();
          apply(t);
        },start);
      },
      cancelTransition() {
        if (!playing && advance) stop();
      },
      reset() {
        prepare();
        end();
        changed();
      }
    };
    return clock;
  }
  return {create,preset,problem,demonstration,previewRange};
})();
