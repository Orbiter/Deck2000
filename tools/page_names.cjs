// Public names are independent of geometry filenames, joints and draft IDs.
// Use the same family name for every size. Dimensions come from DeckCatalog.
'use strict';
const {electronicsName} = require('./electronics_names.cjs');

// Project or component, optional platform, purpose. Use only a platform
// included in the assembly or explicitly supported by the build guide.
function model(project,platform,purpose,short,urlName) {
  const name = [project,platform,purpose].filter(Boolean).join(' ');
  return {name,short:short || name,urlName};
}
const models = {
  chick:model('PIP','Raspberry Pi Pico 2','Hopping Chick Robot','PIP Hopping Chick Robot'),
  'robot-duo':model('DUO','Raspberry Pi Pico 2','Biped Robot','DUO Biped Robot'),
  'robot-stride':model('STRIDE','Arduino','Quadruped Walking Robot','STRIDE Quadruped Robot'),
  'rat01-mini':model('RAT-01 Mini V2','ESP32-S3','Robot Rover','RAT-01 Mini V2 Rover'),
  'rat01-sprint':model('RAT-01 Sprint','ESP32-S3','Scout Rover','RAT-01 Sprint Scout Rover'),
  cyberpi4:model('CyberPi4','','Dual Fan Frame',null,'CyberPi'),
  cyberrack:model('CyberRack','','Modular Electronics Rack'),
  deck9:model('Deck 9','Raspberry Pi 4','HDMI Touchscreen Frame','Deck 9 HDMI Touchscreen Frame'),
  'deck9-case':model('Deck 9','Raspberry Pi 4','Cyberdeck Case','Deck 9 Cyberdeck Case'),
  'feetech-st3215':model('Feetech ST-3215-C018','','Servo Joint'),
  rat01:model('RAT-01','','Modular Robot Rover'),
  'rat01-pack':model('RAT-01','','Robot Rover Travel Configuration','RAT-01 Travel Configuration'),
  rds3218:model('RDS3218','AS5600','Servo Joint','RDS3218 Servo Joint'),
  'robot-gripper':model('RDS3218','','Swing Jaw Robot Gripper'),
  'robot-pan-tilt':model('SG90','','Pan and Tilt OV5647 Camera Mount','SG90 Pan and Tilt Camera Mount'),
  'robot-twin-gripper':model('Twin SG90','','Servo Robot Gripper'),
  cube:model('120 mm','','Cube Frame')
};
for (const size of ['8x8','8x32','16x16']) {
  models['matrix-'+size] = model('WS2812B',size.replace('x','×'),'RGB LED Matrix Frame');
}

const families = {
  bezel_ssd1306:'SSD1306 OLED Display Bezel',
  blade_plain:'Slide-in rack panel', blade_raster:'Perforated rack panel',
  'connector_corner-b':'Bottom stacking foot', 'connector_corner-t':'Top stacking socket',
  connector_corner:'Corner connector', connector_edge:'Reversible edge connector',
  'connector_hex-120':'120° Strut Joining Plate', 'connector_hex-60':'60° Strut Joining Plate',
  connector_link:'Parallel link', connector_pad:'Connector pad',
  decor_deck2000:'Deck2000 nameplate', decor_grille:'Decorative grille',
  decor_mark:'Marker tile', decor_strip:'Trim strip',
  'frame-b_holes-a':'Rack bottom frame A', 'frame-b_holes-b':'Rack bottom frame B',
  'frame-c_holes-a':'C frame with hole pattern A', 'frame-r_inlay':'Reversible inlay frame',
  'frame-s_fan':'Fan mounting frame', 'frame-t_holes-a':'Rack top frame A',
  'frame-t_holes-b':'Rack top frame B', glide_front:'Front glide',
  glide_round:'Round robot glide', handle:'Rack handle',
  'mount_3s_18650':'3S 18650 battery holder mount',
  mount_drv8833:'DRV8833 motor driver mount', mount_esp32_2432s028r:'ESP32-2432S028R display mount',
  mount_jack_n20:'N20 leveling jack mount', mount_jgy370:'JGY-370 Gear Motor Mount',
  mount_kcd1:'KCD1-101 rocker switch frame', mount_l76k:'L76K GNSS mount',
  mount_n20:'N20 Gear Motor Face Mount', mount_n20_angle:'N20 Gear Motor 90° Mount',
  mount_ov5647_sg90:'OV5647 camera pan bracket for SG90', mount_ov5647_strut:'OV5647 camera strut mount',
  mount_rain_yl83:'YL-83 rain sensor cradle', mount_rds3218:'RDS3218 flat servo adapter',
  mount_rds3218_angle:'RDS3218 right-angle servo adapter', mount_sg90:'SG90 Servo Motor Mount',
  mount_sg90_crank:'SG90 drive crank', mount_sg90_double:'Double-sided SG90 servo plate',
  mount_sg90_fork:'SG90 roll fork', mount_sg90_fourbar:'SG90 two-row four-bar carrier',
  mount_sg90_lever:'SG90 double horn lever', mount_sg90_link:'SG90 articulated link',
  mount_sg90_sole:'SG90 robot foot', mount_sg90_twin:'Twin SG90 servo bracket',
  mount_ssd1306:'SSD1306 OLED Display Cradle', mount_tb6612fng:'TB6612FNG motor driver mount',
  mount_tt:'TT Gear Motor Side Mount', mount_tt_saddle:'TT gearbox saddle',
  'mount_usb-a':'USB Type-A mounting plate', mount_vl53l0x:'VL53L0X sensor mount',
  mount_ws2812b_16x16:'WS2812B 16×16 matrix carrier', mount_ws2812b_8x32:'WS2812B 8×32 matrix carrier',
  mount_ws2812b_8x8:'WS2812B 8×8 matrix carrier',
  pcb_perfboard:'Prototyping PCB',
  plate:'Enclosure panel', 'plate_face-a':'Plain type A faceplate',
  'plate_face-a_cable':'Cable access panel', 'plate_face-a_rim-a':'Type A faceplate with rim A',
  'plate_face-a_rim-b':'Type A faceplate with rim B', 'plate_face-a_vent':'Vented type A faceplate',
  'plate_face-b':'Plain type B faceplate', 'plate_face-c_vent':'Type C vent plate',
  plate_face_vent:'Vented faceplate with end rails', plate_inlay:'Plain inlay plate',
  plate_inlay_dual:'Dual mount inlay', plate_inlay_grid:'Electronics grid inlay',
  plate_inlay_six:'Six mount inlay', plate_inlay_slots:'Slotted inlay',
  plate_inlay_sonar:'HC-SR04 sonar inlay', plate_inlay_triple:'Triple mount inlay',
  plate_vent:'Ventilation grille',
  'strut_holes-a_nut-d':'Double-groove strut A', 'strut_holes-a_nut-f':'Front strut A',
  'strut_holes-a_nut-s':'Side strut A', 'strut_holes-b_nut-f':'Front strut B',
  tire_sport:'N20 wheel chevron tire', wheel_n20:'N20 D-shaft wheel'
};

const parts = {
  mount_deck9_tray_192_145_03:'Deck 9 Raspberry Pi 4 Electronics Tray',
  mount_feetech_cradle_050_044_020:'Feetech ST-3215 Servo Cradle',
  mount_feetech_yoke_030_046_040:'Feetech ST-3215 Servo Yoke',
  mount_n20_corner_043_040_023:'N20 Gear Motor Reversible Corner Mount',
  mount_as5600_040_029_053:'AS5600 Angle Sensor Arm',
  mount_ov5647_yoke_040_053_018:'OV5647 Camera Tilt Yoke',
  plate_inlay_pcb_065_129_03:'Raspberry Pi PCB Inlay', plate_end_050_080_008:'Captive M3 latch end plate',
  plate_end_060_080_008:'Captive M3 latch end plate',
  'plate_face-a_shelf_040_150_18':'Reversible shelf wall',
  rail_m3_040_010_018:'Raised M3 crossbar', rail_m3_060_010_010:'Solid M3 rail',
  rail_side_150_015_008:'Side rail', mount_bearing_opposed_046_040_020:'Tilt bearing mount'
};

// For hardware, the order size → function distinguishes thread and
// length from the measured bounding box or a supplier's pack quantity.
const hardware = {
  insert_m3_5p7:'M3×5.7 mm Heat-Set Threaded Insert',
  magnet_ndfeb_diametral_006_02p5:'Ø6×2.5 mm Diametrically Magnetized Neodymium Disc',
  'moving-parts_rds3218_yoke':'RDS3218 Servo U-Bracket',
  'moving-parts_sg90_double_horn':'SG90 Double Servo Horn',
  nut_m2p5_02:'M2.5 Hex Nut',
  screw_m1p6_04_pan:'M1.6×4 Micro Pan Head Screw',
  screw_m2p5_06_csk:'M2.5×6 DIN 965 Countersunk Screw',
  screw_m2p5_06_small:'M2.5×6 Small Head Screw',
  screw_shoulder_04_030:'M3 Shoulder Screw · Ø4×30 mm',
  screw_standoff_m2p5_20:'M2.5 Female PCB Standoff · 20 mm',
  screw_standoff_m3_20:'M3 Hex Standoff · 20 mm',
  spring_od9_025:'Ø9×25 mm Compression Spring',
  wheel_tt_065:'TT Gear Motor Wheel · 65 mm',
  axle:'Hex Bolt',bolt_button_m3:'Button Head Screw',bolt_countersunk_m3:'Countersunk Screw',
  bolt_set_m3:'Set Screw',bolt_square_m3:'Square Head Bolt',bolt_wing_m3:'Wing Bolt',
  nut_cap_m3:'M3 Cap Nut',nut_eye_m3:'M3 Eye Nut',nut_hex_m3:'M3 Hex Nut',
  nut_knurled_m3:'M3 Knurled Nut',nut_lock_m3:'M3 Lock Nut',
  nut_slot_m3:'M3 T-Slot Nut',spacer_m3:'M3 Hex Standoff · 8 mm',washer_m3:'M3 Flat Washer',
  bearing:'3×13×5 mm Bearing',bearing_saddle:'Copper Bearing Saddle',
  gooseneck:'200 mm Flexible Gooseneck',rail_carriage:'Linear Rail Carriage'
};
const profileAccessories = {
  bracket_45:'45° Bracket',bracket_60:'60° Bracket',bracket_inside:'Inside Corner Bracket',
  bracket_l_20:'90° L Bracket · 20×30 mm',bracket_l_30:'90° L Bracket · 30×30 mm',
  bracket_nema17:'NEMA 17 Stepper Motor Bracket',bracket_servo:'Servo Motor Bracket',
  bracket_stepper_flat:'Flat Stepper Motor Bracket',bracket_stepper_micro:'Micro Stepper Motor Bracket',
  bracket_straight:'Straight Joining Bracket',bracket_tee:'T Bracket',cube_clear:'Clear Corner Cube',
  hinge_leaf:'Hinge Leaf',plate_eye:'Eye Plate'
};

function constructionName({id,name}) {
  const key = id.replace(/^aluminium-struts_10x10_/,'');
  const bolt = key.match(/^(axle|bolt_\w+_m3)_(\d+)$/);
  const screw = key.match(/^screw_m(3|2p5)_(\d+)(_slim|_button)?$/);
  const length = key.match(/^(profile_clear|rail)_(\d+)$/);
  let title = hardware[key], short;
  if (bolt && hardware[bolt[1]]) title = 'M3×'+Number(bolt[2])+' '+hardware[bolt[1]];
  if (screw) title = 'M'+screw[1].replace('p','.')+'×'+Number(screw[2])+' '+
    (screw[3]==='_button'?'Button Head Screw':screw[3]==='_slim'?'Ultra-Low Head Screw':'Socket Head Cap Screw');
  if (length) title = (length[1]==='rail'?'Linear Rail':'10×10 Clear Aluminium Profile')+' · '+Number(length[2])+' mm';
  if (profileAccessories[key]) {
    short = profileAccessories[key];
    title = '10×10 Aluminium Profile '+short;
  }
  if (key.startsWith('guard_clear_')) title = 'WS2812B '+name.match(/\d+×\d+/)[0]+' LED Matrix Clear Guard';
  if (!title) throw Error('Add a construction name for '+id);
  return {name:title,short:short || title};
}

function partName({id,name,spec}) {
  const family = id.replace(/(_\d+(p\d+)?){2,3}$/,'');
  const short = parts[id] || (name!==id && family!=='decor_deck2000' ? name : families[family]);
  if (!short || !spec) throw Error('Add a public part name and dimensions for '+id);
  return {name:short+' · '+spec,short};
}

function slug(text) {
  return text.toLowerCase().replace(/″/g,' inch').replace(/°/g,' degree')
    .replace(/\s*×\s*/g,'x').normalize('NFKC').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

// The preview renderer and static pages must use exactly the same basename.
function publicName(section,item) {
  const identity = {models:()=>models[item.id],parts:partName,
    electronics:electronicsName,construction:constructionName}[section](item);
  if (!identity?.name || !identity.short) throw Error('Missing public name for '+item.id);
  const {urlName,...fields} = identity;
  const filename = slug(urlName || identity.name);
  if (section==='electronics' && identity.number) {
    const code = '-'+slug(identity.number)+'-';
    const path = '-'+filename+'-';
    if (!path.includes(code) || path.indexOf(code)!==path.lastIndexOf(code))
      throw Error('Include product number '+identity.number+' exactly once in '+filename);
  }
  return {...fields,slug:filename};
}
module.exports = {publicName,slug};
