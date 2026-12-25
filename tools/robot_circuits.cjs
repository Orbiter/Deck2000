'use strict';
// Combined assignments from the build guides. Do not combine independent
// default pairings: the sonar, motors and servos would compete for GPIO.
const {document,verify,library}=require('./circuits.cjs');

module.exports=function build(id) {
  const model=require('../docs/models/'+id+'/model.json');
  const doc=document(id,'assembly');
  doc.model=id;
  const mounted=new Map(model.instances.map(i=>[i.id,i.helper]));
  const instances=new Map();
  function add(name,definition=mounted.get(name),parameters){
    if(!library.definitions[definition] || instances.has(name)) throw Error(id+' invalid component '+name);
    const item={id:name,definition};
    if(mounted.has(name)){
      if(definition!==mounted.get(name)) throw Error(id+' incorrect binding '+name);
      item.modelInstance=name;
    }
    if(parameters) item.parameters=parameters;
    doc.instances.push(item);
    instances.set(name,item);
    return name;
  }
  function pin(name,p){return [name,String(p)];}
  function link(a,b,kind='wire',attrs={}) {
    doc.links.push({id:'w'+(doc.links.length+1),a,b,kind,...attrs});
  }
  const separate=(a,b)=>doc.requirements.push({kind:'separate',a,b});
  function series(name,type,a,b,params){
    add(name,type,params);
    const [x,y]=type==='polarized-capacitor'?['+','−']:['1','2'];
    if(type==='polarized-capacitor'){
      doc.requirements.push({kind:'join',a,b:pin(name,x)},{kind:'join',a:b,b:pin(name,y)});
      separate(a,b);
    }
    link(a,pin(name,x));
    link(pin(name,y),b);
  }
  const line=(role,...contacts)=>({role,contacts});
  const duo=id==='robot-duo', chick=id==='chick', stride=id==='robot-stride';
  const control=stride?add('nano','electronics_arduino_nano_v3'):add(duo?'pico':'controller');
  if(duo||stride) doc.program={controller:control,file:duo?'duo.py':'Stride/Stride.ino',
    environment:duo?'micropython':'arduino'};
  const cpu=n=>pin(control,n);
  const routes=library.definitions[instances.get(control).definition].routes;
  const ground=cpu(routes.g);
  const usb=()=>link(pin(add('usb','usb'),'usb'),cpu('usb'),'cable');
  doc.limitations.push('Connector internals, fuses, cable ratings and actuator loads require bench review. No firmware or dynamics are executed.');

  function servos(assignments){
    add('servo-supply','power',{voltageV:4.8});
    const supply=pin('servo-supply','+'),ret=pin('servo-supply','−');
    // The ground reference lead carries no intended servo return current.
    link(ret,duo?pin('breadboard','B8'):ground);
    doc.requirements.push({kind:'join',a:ret,b:ground});
    if(duo){
      add('servo-main-fuse','fuse');
      link(supply,pin('servo-main-fuse',1));
      doc.limitations.push('The reference lead uses B8 on the ground clip. Servo return leads go to the supply. Main and branch fuses represent separate terminals. Their ratings and continuity require review.');
    }
    separate(supply,ground);
    separate(supply,cpu(routes.v));
    const bus={kind:'pwm',frequencyHz:50,lines:[]};
    for(const [name,n] of assignments){
      add(name);
      const signal=pin(name,'PWM');
      link(duo?pin('breadboard','A'+n):cpu(n),signal);
      let positive=supply;
      if(duo){
        const branch=add(name+'-fuse','fuse');
        link(pin('servo-main-fuse',2),pin(branch,1));
        positive=pin(branch,2);
        separate(positive,ground);
        separate(positive,cpu(routes.v));
      }
      for(const [rail,p] of [[positive,'+'],[ret,'GND']]){
        link(rail,pin(name,p));
        doc.requirements.push({kind:'join',a:rail,b:pin(name,p)});
      }
      bus.lines.push(line(name,cpu(n),signal));
    }
    doc.buses.push(bus);
    doc.limitations.push('Servo branch protection, peak currents, signal thresholds and mechanical limits are unverified.');
  }
  function sensors(){
    add('imu'); add('range');
    const bus={kind:'i2c',peripheral:'I2C0',frequencyHz:100000,lines:[],
      targets:[{instance:'imu',address7:0x68},{instance:'range',address7:0x29}]};
    for(const [role,n,p] of [['SDA',6,4],['SCL',7,3]]) {
      bus.lines.push(line(role,cpu(n),pin('imu',p),pin('range',p)));
      if(!duo) for(const name of ['imu','range']) link(cpu(n),pin(name,p));
    }
    doc.buses.push(bus);
    doc.requirements.push({kind:'join',a:pin('imu',7),b:ground});
    doc.open.push(...[5,6,8].map(n=>pin('imu',n)),pin('range',5),pin('range',6));
    doc.limitations.push('Verify the regulated GY-521 carrier and both I²C pull-up voltages.');
  }
  if(duo){
    sensors();
    usb();
    add('breadboard'); add('pico-front'); add('pico-rear'); add('imu-header');
    const hole=k=>pin('breadboard',k);
    // Post 1 is the lowest numbered row occupied by each strip.
    for(let i=1;i<=20;i++){
      link(cpu(i),hole('C'+i),'seat',{through:pin('pico-front',i)});
      link(cpu(41-i),hole('H'+i),'seat',{through:pin('pico-rear',i)});
    }
    for(let i=1;i<=8;i++)
      link(pin('imu',9-i),hole('F'+(21+i)),'seat',{through:pin('imu-header',i)});
    for(const [a,b] of [['A6','J26'],['A7','J27'],['J1','J29'],['A8','L-1'],
        ['J28','L-2'],['J23','L-3'],['J5','L+1']]) link(hole(a),hole(b),'jumper');
    for(const [a,b] of [['L-1','L-2'],['L-2','L-3'],['L-3','L-4'],['L+1','L+2']])
      link(hole(a),hole(b),'rail');
    ['L+2','L-4','I27','I26'].forEach((h,i)=>link(hole(h),pin('range',i+1)));
    for(const [name,p,n] of [['imu',1,40],['imu',2,8],['range',1,36],['range',2,8]])
      doc.requirements.push({kind:'join',a:pin(name,p),b:cpu(n)});
    separate(cpu(36),cpu(40));
    separate(cpu(36),ground);
    separate(cpu(40),ground);
    servos([['left-upper-motor',9],['left-lower-motor',10],['left-roll',11],
      ['right-upper-motor',12],['right-lower-motor',14],['right-roll',15]]);
    doc.limitations.push('USB test configuration. The V3 holder is disconnected. Example left rail holes require a continuity check. The range sensor shares I²C but the walking loop uses only the IMU.');
  } else if(stride){
    usb();
    servos(['front-left','front-right','rear-left','rear-right'].flatMap((leg,i)=>
      [[leg+'-hip',5+2*i],[leg+'-knee',6+2*i]]));
    doc.limitations.push('The external Nano is an example controller on the empty deck.');
  } else if(chick){
    sensors();
    add('buck'); add('bridge'); add('drive'); add('head-screen');
    add('bench','power'); add('adapter','usb_source_5v');
    const v=pin('buck',5);
    series('input-fuse','fuse',pin('bench','+'),pin('buck',2));
    link(pin('bench','−'),pin('buck',3));
    link(pin('buck',4),ground);
    for(const [name,p,g] of [[control,39,8],['imu',1,2],['bridge',10,9],['adapter','IN+','IN−']]){
      series(name+'-fuse','fuse',v,pin(name,p));
      if(name!==control) link(pin('buck',4),pin(name,g));
    }
    link(pin('adapter','usb'),pin('head-screen','usb'),'cable');
    link(ground,pin('imu',7));
    link(ground,pin('range',2));
    link(cpu(36),pin('range',1));
    link(cpu(9),pin('bridge',12)); link(cpu(10),pin('bridge',11));
    doc.buses.push({kind:'gpio',lines:[line('IN1',cpu(9),pin('bridge',12)),line('IN2',cpu(10),pin('bridge',11))]});
    link(ground,pin('bridge',7)); link(ground,pin('bridge',8));
    link(pin('bridge',2),pin('drive','A+')); link(pin('bridge',3),pin('drive','A−'));
    doc.open.push(pin('bridge',4),pin('bridge',5),pin('buck',1));
    servos([['pan',14],['neck-tilt',15],['head-jaw',16]]);
    doc.limitations.push('The display runs independently. Check the regulator input and every protected branch. A fuse has two separate terminals in the graph.');
  } else if(['rat01','rat01-mini','rat01-sprint'].includes(id)){
    const mini=id==='rat01-mini';
    const sw=add(mini?'drive-switch':'power');
    add('sonar');
    add('logic-5v','power',{voltageV:5});
    add('drive-pack','power');
    doc.states=['drive-off','drive-on'];
    // Model verified supply output terminals without inventing a USB pinout.
    series('logic-fuse','fuse',pin('logic-5v','+'),cpu('J1.21'));
    link(pin('logic-5v','−'),ground);
    link(cpu('J1.21'),pin('sonar',1));
    link(ground,pin('sonar',4));
    link(cpu('J1.8'),pin('sonar',2));
    series('echo-high','resistor',pin('sonar',3),cpu('J1.9'),{resistanceOhm:330,tolerancePercent:1});
    series('echo-low','resistor',cpu('J1.9'),ground,{resistanceOhm:470,tolerancePercent:1});
    separate(pin('sonar',3),cpu('J1.9'));
    series('drive-fuse','fuse',pin('drive-pack','+'),pin(sw,'tab0'));
    link(pin(sw,'tab0'),pin(sw,'tab1'),'switch',{states:['drive-on']});
    const vm=pin(sw,'tab1'),ret=pin('drive-pack','−');
    link(ret,ground);
    separate(vm,cpu('J1.21'));
    for(const axle of mini?['front-','rear-']:['']){
      const bridge=add(mini?axle+'driver':'bridge');
      link(vm,pin(bridge,10)); link(ret,pin(bridge,9));
      series(bridge+'-bulk','polarized-capacitor',pin(bridge,10),pin(bridge,9),{capacitanceF:100e-6,ratingV:10});
      [12,11,8,7].forEach((n,j)=>link(cpu('J1.'+(4+j)),pin(bridge,n)));
      for(const [side,n] of [['left',2],['right',4]]){
        const motor=add(axle+side+'-motor');
        link(pin(bridge,n),pin(motor,'A+')); link(pin(bridge,n+1),pin(motor,'A−'));
        series(motor+'-filter','capacitor',pin(motor,'A+'),pin(motor,'A−'),{capacitanceF:1e-7});
      }
    }
    const display=add(mini?'shell-display':'lid-display');
    const drivers=mini?['front-driver','rear-driver']:['bridge'];
    doc.buses.push({kind:'gpio',lines:[12,11,8,7].map((n,j)=>
      line('IN'+(j+1),cpu('J1.'+(4+j)),...drivers.map(driver=>pin(driver,n))))});
    doc.buses.push({kind:'pulse',lines:[line('TRIG',cpu('J1.8'),pin('sonar',2)),
      line('ECHO',cpu('J1.9'),pin('echo-high',2),pin('echo-low',1))]});
    const bus={kind:'i2c',lines:[line('SDA',cpu(routes.sda)),line('SCL',cpu(routes.scl))],targets:[]};
    function busDevice(name,v,g){
      link(cpu(routes.v),pin(name,v)); link(ground,pin(name,g));
      bus.lines.forEach((l,i)=>{const end=pin(name,4-i);l.contacts.push(end);link(l.contacts[0],end);});
    }
    busDevice(display,2,1);
    if(id==='rat01'){
      for(const [name,shutdown,address7] of [['front-lidar','J1.16',0x30],['rear-lidar','J1.17',0x31]]){
        busDevice(add(name),1,2);
        link(cpu(shutdown),pin(name,6));
        bus.targets.push({instance:name,address7});
        doc.open.push(pin(name,5));
      }
      doc.limitations.push('Addresses describe the configured bus. Both sensors reset to 0x29. Follow the XSHUT sequence. Stored servo and IMU are unconnected.');
    }
    doc.buses.push(bus);
    doc.limitations.push('Optional OLED fitted. Scan for its address. Logic supply denotes the verified output. Pack voltage, fuse ratings, motor polarity and stall margins need review.');
  } else throw Error('Missing robot circuit '+id);
  // Include electrically inactive hardware present in this assembly.
  // Never infer contacts or the placement of unrecorded breadboard leads.
  for(const [name,helper] of mounted) if(library.definitions[helper] && !instances.has(name)){
    add(name,helper);
    doc.instances.at(-1).disconnectedIn=doc.states;
  }
  if(id.startsWith('rat01')){
    doc.limitations.push('Use the separate regulated 5 V option. The shield stays disconnected. Motor windings must match the drive pack. Breadboard routing is unspecified.');
  }
  verify(doc);
  return doc;
};
