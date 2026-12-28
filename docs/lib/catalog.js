'use strict';

// Translate the offline catalogs into one interface. The browser only needs
// metadata, available downloads and an optional set of placed mesh layers.
const DeckCatalog = (() => {
  // Section pages share the same bundles, even after an in-page navigation.
  const root = typeof document !== 'undefined' && document.currentScript ?
    new URL('../',document.currentScript.src) : null;
  function dimensions(id) {
    const suffix = id.match(/(?:_\d+(?:p\d+)?){1,3}$/)?.[0];
    return suffix ? suffix.slice(1).split('_').map(n => Number(n.replace('p','.'))).join(' × ') + ' mm' : '';
  }

  // The facet is independent of the file ID. Older designs keep the IDs
  // used by downloads, joint definitions, helper mounts and saved assemblies.
  const customPrints = {
    decor_rat_046_016_002:'RAT-01 · RAT lettering',
    decor_digits_027_016_002:'RAT-01 · 01 numerals',

    mount_deck9_side_040_160_019:'Deck 9 · Side rail',
    mount_deck9_tray_192_145_03:'Deck 9 · Electronics tray',

    chick_bill_031_020_11:'PIP · Upper bill',
    chick_breast_100_098_48:'PIP · Sensor and electronics housing',
    chick_cam_023_004_28:'PIP · Linear cam',
    chick_cam_025_004_30:'PIP · Variable-pitch cam',
    chick_carrier_116_102_73:'PIP · Motor deck',
    chick_cover_113_003_87:'PIP · Rear cover',
    chick_crest_030_043_24:'PIP · Crest',
    chick_foot_042_076_50:'PIP · Rocker foot',
    chick_helmet_114_086_88:'PIP · Head shell',
    chick_jaw_027_057_07:'PIP · Lower bill and linkage',
    chick_slider_082_012_17:'PIP · Foot crosshead',
    chick_wing_027_043_44:'PIP · Reversible wing',
    chick_yoke_052_048_31:'PIP · Head yoke',
    decor_pip_026_009_02:'PIP · Nameplate',

    mount_rds3218_grip_fixed_060_030_112:'RDS3218 gripper · Fixed jaw',
    mount_rds3218_grip_moving_042_030_045:'RDS3218 gripper · Moving jaw'
  };

  // Standard display name followed by former labels for search and saved filters.
  const sharedParts = {
    mount_feetech_cradle_050_044_020:['Feetech ST-3215 · Fixed U-cradle'],
    mount_feetech_yoke_030_046_040:['Feetech ST-3215 · Moving U-bracket'],
    'plate_face-a_shelf_040_150_18':['Reversible shelf wall · 150 mm','Deck 9 · Raspberry Pi side panel','Deck 9 · V8 battery side panel'],
    plate_inlay_pcb_065_129_03:['PCB inlay · 65 × 129 mm'],
    connector_pcb_m2p5_006_006_07:['PCB locating post · M2.5 × 5 mm'],
    mount_vl53l0x_040_020_03:['VL53L0X · LiDAR grille tile'],
    'plate_face-c_vent_030_040_03':['Vent plate · 20 × 30 mm centers'],
    plate_end_050_080_008:['50 mm end plate · Captive M3 latch'],
    plate_end_060_080_008:['End plate · Captive M3 latch','RAT-01 · End tile'],
    plate_sonar_080_050_008:['HC-SR04 · Sonar end plate','RAT-01 · Sonar mask'],
    plate_switch_080_050_008:['KCD1 · Switch end plate','RAT-01 · Switch panel'],
    plate_blank_044_034_008:['Display blanking plate · 36 mm centers','RAT-01 · Display blanking plate'],
    handle_bridge_020_084_032:['Lift bridge · 40 mm centers','RAT-01 · Lift bridge'],
    rail_side_150_015_008:['150 mm side rail · 140 mm post spacing','RAT-01 · Motor wall rail'],
    retainer_m3_030_010_005:['Captive M3 screw cover · 20 mm centers','RAT-01 · Captive M3 screw cover'],
    mount_bearing_opposed_046_040_020:['Tilt bearing mount · 3 × 13 × 5 mm','Pan and tilt · Bearing support'],
    mount_ov5647_yoke_040_053_018:['OV5647 · Tilt yoke and payload mount','Pan and tilt · OV5647 camera yoke'],
    mount_sg90_claw_030_084_05:['SG90 · Reversible gripper finger','Twin SG90 gripper · Reversible finger'],
    plate_tt_070_150_02:['TT motor plate · Reversible', 'RAT-01 · Drive panel', 'RAT-01 Sprint · Left motor wall with intake', 'RAT-01 Sprint · Right motor wall with intake']
  };

  const partNames = {
    rail_m3_040_010_018:'40 mm raised crossbar · M3 end and top seats',
    mount_mb102_v3_100_094_021:'MB-102 + V3 · Removable electronics deck',
    mount_sg90_fourbar_067_054_033:'SG90 · Paired four-bar carrier',
    rail_m3_060_010_010:'60 mm solid rail · Five M3 insert seats',
    mount_as5600_040_029_053:'AS5600 · Fixed sensor arm',
    mount_magnet_d6_020_020_05:'Ø6 mm disc magnet · Follower cap',
    mount_n20_corner_043_040_023:'N20 · Reversible corner mount',
    mount_sg90_pan_090_040_03:'SG90 · Pan-tilt platform mount',
    mount_sg90_tilt_040_049_015:'SG90 · Pan-tilt servo mount',
    'plate_face-a_usb_040_080_02':'USB and Ethernet access plate'
  };

  function parts(files, descriptions) {
    const entries = new Map();
    for (const [name, encoded] of Object.entries(files)) {
      const match = name.match(/^(.+)\.(obj|stl)$/i);
      if (!match) continue;
      const id = match[1], format = match[2].toLowerCase();
      if (!entries.has(id)) {
        const entry = {id, name:partNames[id] || id, spec:dimensions(id), description:descriptions[id], files:{}};
        if (id === 'mount_sg90_pan_090_040_03') entry.keywords = ['Pan and tilt · SG90 pan deck'];
        if (id === 'mount_sg90_tilt_040_049_015') entry.keywords = ['Pan and tilt · SG90 tilt stand'];
        if (id === 'plate_face-c_vent_040_110_02') entry.keywords = ['Deck 9 · Full-width front vent','Reversible vent plate · 110 mm'];
        if (Object.hasOwn(sharedParts,id)) {
          [entry.name,...entry.keywords] = sharedParts[id];
        }
        if (Object.hasOwn(customPrints,id) || id.startsWith('custom_')) {
          entry.group = 'custom';
          entry.name = customPrints[id] || id;
          // Old filtered bookmarks can also contain the former facet label.
          if (id.startsWith('chick_')) entry.keywords = ['PIP · Chick'];
          if (id.startsWith('mount_')) entry.keywords = ['Mounts'];
        }
        entries.set(id,entry);
      }
      const file = {name, encoded, editable:format === 'obj'};
      if (file.editable) file.comment = descriptions[id];
      if (id.startsWith('decor_pip_')) {
        file.initial = {angle:-1.55,elevation:1.28,zoom:1.1};
      }
      if (id.startsWith('decor_deck2000_')) {
        entries.get(id).name = 'DECK2000.org · ' + Number(id.split('_')[2]) + ' mm';
        file.showFinish = format === 'obj';
        file.initial = {angle:-1.45,elevation:1.28,zoom:1.1};
      }
      entries.get(id).files[format] = file;
    }
    return [...entries.values()];
  }

  const electronicGroups = new Set(['connector','displays','power','controllers','motor','electronics','fan','emitter','passive','pcb']);

  function helperFile(id, item) {
    const encoded = item.kitObj || item.detailObj || item.obj;
    // Show flat, painted perfboards from the same angle as their fit samples.
    if (item.facet === 'pcb') return {name:id+'.obj',encoded,showFinish:true,
      initial:{angle:-.72,elevation:1.04,zoom:1.1}};
    const instance = {id, position:[0,0,0], rotation:item.previewRotation || [0,0,0],
      color:item.color, defaultColor:'#bc793e'};
    if (item.detailObj || (item.facet || id.split('_')[0]) === 'screw') {
      // Show the drive and the flanks together, or look into the threaded bore.
      instance.fastener = true;
      const spacer = id === 'aluminium-struts_10x10_spacer_m3' || id === 'screw_standoff_m3_20';
      if (!spacer && !id.startsWith('insert_')) instance.color = '#b4c1ce';
      if (spacer) instance.rotation = [0,-43,10];
      else if (id.startsWith('screw_standoff_')) instance.rotation = [0,143,12];
      else if (/^(screw_|.*_(bolt|axle)_)/.test(id)) instance.rotation = [0,130,6];
      else if (id.endsWith('_nut_eye_m3')) instance.rotation = [150,0,15];
      else if (/_nut_(cap|lock)_/.test(id)) instance.rotation = [170,0,15];
      else if (!id.startsWith('insert_')) instance.rotation = [-10,0,12];
    }
    return {name:id + '.obj', encoded, layers:[{encoded,instance}],
      discs:item.placement?.discFaces && ['drive_disc','idler_disc']};
  }

  function helpers(records, wiring) {
    return Object.entries(records).map(([id, item]) => ({
      id, name:item.name, spec:item.spec || dimensions(id), description:item.description,
      wiring:wiring?.profile(id), fitSample:item.fitSample,
      group:item.facet || id.split('_')[0], facetName:item.facetName, keywords:Object.keys(item.articles || {}),
      details:[item.credit, item.changes],
      links:[[item.primary ? 'Article ' + item.primary : 'Source',item.source],
        ...Object.entries(item.articles || {}).filter(([sku]) => sku !== item.primary)
          .map(([sku,url]) => ['Also in ' + sku,url]),
        [item.license,'components/' + (item.licenseId || id) + '.LICENSE.txt']],
      files:{obj:helperFile(id,item)}
    }));
  }

  // Early 10x10 links and drafts used the supplier's domain label as a prefix.
  // Only migrate known article references. Unrelated or unknown IDs stay intact.
  function legacyHelpers(records) {
    const aliases = new Map();
    if (records.electronics_mpu6050_gy521_compact) aliases.set('electronics_mpu6050_gy521','electronics_mpu6050_gy521_compact');
    if (records.electronics_usb_a_2_wire) aliases.set('connector_usb-a_024_015_018','electronics_usb_a_2_wire');
    if (records.insert_m3_5p7) {
      for (const old of ['insert_m3_04','insert_m3_04_d4']) aliases.set(old,'insert_m3_5p7');
    }
    for (const [id,item] of Object.entries(records)) {
      if (!id.startsWith('aluminium-struts_10x10_')) continue;
      const supplier = item.source.match(/^https:\/\/www\.([a-z0-9-]+)\./)?.[1];
      if (!supplier) continue;
      const prefix = supplier + '10x10';
      aliases.set(prefix,'aluminium-struts');
      const legacy = id.replace('aluminium-struts_10x10',prefix);
      aliases.set(legacy,id);
      if (id.startsWith('aluminium-struts_10x10_profile_clear_') || id === 'aluminium-struts_10x10_cube_clear') {
        aliases.set(id.replace('_clear', '_black'),id);
        aliases.set(legacy.replace('_clear', '_black'),id);
      }
    }
    return aliases;
  }

  // Old bookmarks open the replacement part. Never substitute a different
  // size in a model or a saved assembly.
  const partReplacements = new Map([
    ['mount_sg90_fourbar_020_044_018',{id:'mount_sg90_fourbar_067_054_033',
      message:'The paired carrier replaces both single hip plates. Print one for DUO.'}],
    ['mount_pico2_gy521_044_054_05',{id:'mount_mb102_v3_100_094_021',
      message:'The Pico 2 and GY-521 now plug into the MB-102 on the removable deck.'}],
    ...['plate_face-a_pi_040_150_074','plate_face-a_v8_040_150_066'].map(old=>[old,{
      id:'plate_face-a_shelf_040_150_18',
      message:'Each side now uses one shelf wall, a 65 × 129 PCB inlay and four M2.5 locating posts. See the compact enclosure for placement.'}]),
    ['custom_cyberpi4_mounting-tray_085_105_13',{id:'plate_inlay_grid_065_099_03',
      message:'The CyberPi4 grid fits in an 80 × 120 mm C frame with removable standoffs.'}],
    ['custom_cyberpi4_front-panel_100_120_03p6',{id:'plate_inlay_dual_065_099_08',
      message:'Use the two socket bays in a portrait 80 × 120 mm C frame.'}],
    ['custom_rat01-sprint_service-tray_079_105_03',{id:'plate_inlay_grid_065_099_03',
      message:'Sprint uses the shorter grid with six connector pads. See the updated tray guide.'}],
    ['custom_rat01_lift-off-lid_219_149_13',{id:'frame-c_holes-a_080_150_10',
      message:'Use two frames, two slotted inlays and a center vent. Fit 50 mm end plates for the new latch spacing.'}],
    ['custom_rat01_instrument-panel_100_080_02p6',{id:'plate_inlay_sonar_065_099_08',
      message:'Use the 5 mm rim, two 50 mm ends and M3 × 12 glide screws.'}],
    ...['99','129'].map(length => ['plate_inlay_65_'+length+'_03',{
      id:'plate_inlay_065_'+length+'_03',message:'The inlay filename now starts with plate_inlay_065_. Its dimensions are unchanged.'}]),
    ...[['064_099','065_99'],['064_129','065_129'],['104_134','105_135']].map(([old,size]) =>
      ['plate_inlay_'+old+'_03',{id:'plate_inlay_'+size+'_03',
        message:'This inlay was resized to fit the existing C frame. Check the dimensions before printing.'}]),
    ['plate_face-a_usb_040_220_02',{id:'plate_face-a_usb_040_080_02',
      message:'The Deck 9 rear uses an 80 mm USB plate, a 60 mm cable plate and an 80 mm vent.'}],
    ['custom_rat01_drive-panel_150_080_02',{id:'plate_tt_070_150_02',
      message:'Use two identical 70 mm TT plates. Both axles move 3 mm toward the rear. Keep the vents forward.'}],
    ...['left','right'].map(side=>['custom_rat01-sprint_intake-'+side+'_150_070_17',{id:'plate_tt_070_150_02',
      message:'Sprint uses two identical TT plates. Support the tray on four 30 mm posts as shown in the Sprint guide.'}]),
    ['custom_rat01-sprint_canopy_110_149_48',{id:'frame-t_holes-a_080_150_10',
      message:'Sprint uses a stock lid with bolt-on edge connectors. Use the revised end plates and the separate lift bridge.'}],
    ['frame-b_motor_110_150_37',{id:'frame-b_holes-a_120_150_10',
      message:'Mini V2 uses a wider frame with separate posts. Check the revised motor positions in the model.'}],
    ['frame-t_service_110_149_13',{id:'frame-t_holes-a_120_150_10',
      message:'Mini V2 uses a stock lid. Use the revised end plates and two edge connectors for the instrument.'}],
    ['custom_rat01_glide-base_220_150_13',{id:'frame-b_holes-a_220_150_10',
      message:'The full-size RAT-01 uses the stock pattern A frame with the 80 mm front glide and two short inserts. The old underside seats are absent.'}],
    ['custom_rat01-sprint_short-base_080_150_13',{id:'frame-b_holes-a_080_150_10',
      message:'Sprint now uses the stock 80 × 150 mm frame and the 80 mm front-mounted glide.'}],
    ['plate_sonar_080_050_007',{id:'plate_sonar_080_050_008',
      message:'The reinforced version is 8 mm deep. Check the mating parts before printing.'}],
    ['plate_switch_080_050_006',{id:'plate_switch_080_050_008',
      message:'The reinforced version is 8 mm deep. Check the mating parts before printing.'}],
    ['plate_blank_044_034_006',{id:'plate_blank_044_034_008',
      message:'The reinforced version is 8 mm deep. Check the mating parts before printing.'}],
    ['rail_side_150_015_006',{id:'rail_side_150_015_008',
      message:'The reinforced version is 8 mm deep. Check the mating parts before printing.'}],
    ['plate_face-a_vent_040_060_02',{id:'plate_face-c_vent_040_060_02',
      message:'The 60 mm vent plate is now called plate_face-c_vent_040_060_02.'}],
    ['plate_face-a_vent_040_080_02',{id:'plate_face-c_vent_040_080_02',
      message:'The 80 mm reversible vent plate is now called plate_face-c_vent_040_080_02.'}],
    ['plate_face-a_vent_040_110_02',{id:'plate_face-c_vent_040_110_02',
      message:'The 110 mm reversible vent plate is now called plate_face-c_vent_040_110_02.'}],
    ['custom_cyberpi4_rear-panel_100_120_03p6',{id:'plate_face-a_rim-b_120_100',
      message:'CyberPi4 now uses the standard Rim B rear plate without the three extra holes.'}],
    ['plate_face-a_vent_040_220_02',{id:'plate_face-c_vent_040_110_02',
      message:'The 220 mm front vent now uses two identical 110 mm plates. Print two copies.'}]
  ]);
  for (const [part,old] of [
    ['grille_040_020_002',['grille_036_054_002','louver_040_020_002','intake_052_056_002',
      'radiator_036_055_001','screen_045_052_002']],
    ['strip_030_010_002',['chin_038_010_002','fin_015_030_002','hazard_024_004_001',
      'rib_008_034_001','signal_042_006_001','spine_008_056_001','tail_012_026_002','trace_044_016_001']],
    ['mark_010_010_002',['cheek_011_008_001','grip_020_026_002','hex_015_015_002',
      'hook_024_016_001','lamp_008_009_001']],
    ['rat_046_016_002',['rat_072_025_002']],
    ['digits_027_016_002',['digits_042_025_002']]
  ]) {
    for (const id of old) partReplacements.set('decor_'+id,{id:'decor_'+part,
      message:'This trim has changed size. Check the current placement sheet before printing.'});
  }

  // Count the same layers as the viewer, including hardware resolved from joints.
  // A placement or preview color never changes the file needed for printing.
  function billOfMaterials(modelId, layers, files, references) {
    const parts = new Map(), helpers = new Map();
    let count = 0, modified = 0, helperCount = 0;
    for (const {instance, encoded} of layers) {
      const {part, variant, helper} = instance;
      if (helper) {
        helperCount++;
        if (!helpers.has(helper)) {
          helpers.set(helper, {id:helper, name:references[helper]?.name || helper, quantity:0, instanceIds:[]});
        }
        helpers.get(helper).quantity++;
        helpers.get(helper).instanceIds.push(instance.id);
        continue;
      }
      count++;
      if (variant) modified++;
      const key = part + '/' + (variant || '');
      if (!parts.has(key)) {
        const file = variant ?
          {name:modelId + '-' + variant + '.stl', encoded, fromOBJ:true} :
          {name:part + '.stl', encoded:files[part + '.stl']};
        const decor = part.startsWith('decor_');
        parts.set(key, {part, variant, file, quantity:0, instanceIds:[], decor, colors:decor ? new Map() : null});
      }
      const row = parts.get(key);
      row.quantity++;
      row.instanceIds.push(instance.id);
      if (row.colors) {
        row.colors.set(instance.color,(row.colors.get(instance.color) || 0) + 1);
      }
    }
    const sorted = rows => [...rows.keys()].sort().map(key => rows.get(key));
    return {parts:sorted(parts), helpers:sorted(helpers), count, modified, helperCount};
  }

  // Invalidate a still when an instance, finish, variant or generated fastener changes.
  function previewKey(layers) {
    // Trigonometric results for resolved fasteners vary near 90° between
    // browsers and the static generator. Round only the cache key.
    const data = JSON.stringify(layers.map(({instance,encoded})=>[instance,encoded?.key]),
      (_,v) => typeof v === 'number' ? Math.round(v*1e5)/1e5 : v);
    let hash = 2166136261;
    for (let i=0;i<data.length;i++) hash = Math.imul(hash ^ data.charCodeAt(i),16777619);
    return (hash >>> 0).toString(16);
  }

  // The L9110S is taller than the DRV8833 and has wire entries on local -Y.
  // Place its PCB underside 4 mm above the floor, allowing for solder tails
  // and an insulating support. These are dry fits, with no assumed screw seats.
  function l9110sLayout(id) {
    switch (id) {
      case 'rat01':
      case 'rat01-pack':
        return {bridge:[-65,6,18.65,0]};
      case 'rat01-sprint':
        return {bridge:[0,5,18.65,180]};
      case 'rat01-mini':
        return {'front-driver':[22,-42,11.65,0], 'rear-driver':[22,42,11.65,180]};
    }
  }

  function duoCover(instances) {
    return {label:'deck',travel:[0,0,54],withdraw:16,
      parts:['expansion','breadboard','pico','pico-front','pico-rear','imu','imu-header','battery','range',
        ...instances.filter(i=>i.helper==='screw_m2p5_06_small').map(i=>i.id)]};
  }

  const ratModels = ['rat01','rat01-pack','rat01-sprint','rat01-mini'];
  const ratCover = Object.freeze({label:'lid',rat:true});
  function coverFor(id,instances) {
    // Only removable assemblies have a second, selective inspection view.
    // Travel is in model coordinates, independent of the current camera.
    let cover;
    if (ratModels.includes(id)) return ratCover;
    else if (id === 'robot-stride') cover = {label:'deck',travel:[0,0,40],parts:['deck']};
    else if (id === 'robot-duo') cover = duoCover(instances);
    else if (id === 'deck9-case') cover = {label:'lid',travel:[0,80,100],
        parts:['left','right','upper','lower','tray','monitor','nameplate']};
    else if (id === 'chick') cover = {label:'cover',travel:[0,90,0],angle:.95,
        parts:instances.filter(i=>i.id.startsWith('head-cover')).map(i=>i.id)};
    else if (id === 'cyberpi4') cover = {label:'rear',travel:[0,80,0],angle:.92,parts:['rear']};
    else if (id.startsWith('matrix-') && instances.some(i=>i.id==='guard'))
        cover = {label:'guard',travel:[0,116,0],parts:['guard']};
    if (cover?.parts.some(key=>instances.some(p=>p.id===key))) return cover;
  }

  // Catalog builds, personal copies, drafts and simulation captures all use
  // the same neutral placements. Rendering and file caches stay outside them.
  const sameGeometry=(a,b)=>a && b && a.part===b.part && a.helper===b.helper && a.variant===b.variant;
  function meshLayer(instance,sourceId,files,variants,references) {
    return {
      instance:!instance.color && references[instance.helper]?.color ?
        {...instance,color:references[instance.helper].color} : instance,
      encoded:instance.helper ? references[instance.helper]?.obj :
        instance.variant ? variants[sourceId + '/' + instance.variant] : files[instance.part + '.obj']
    };
  }

  // Worker snapshots already include the installed hardware. Resolve only
  // shipped geometry and finishes, keeping the recorded owners and poses.
  function snapshot({model,source,bodies,cover}) {
    const layers=bodies.map(b=>meshLayer(b,source,partCatalog,variantCatalog,helperCatalog));
    return {sourceId:source,model:{id:model},layers,cover};
  }

  function assemblyDefinition(model,sourceId,files,variants,references,mechanics) {
    const layer = instance => meshLayer(instance,sourceId,files,variants,references);
    function resolve(data) {
      // Assemblies without installed joints need a port index only when
      // a tool requests it. Keep this work out of gallery startup.
      let analysis, bill, index, connections, masses;
      function analyze() {
        return analysis ??= mechanics ? DeckMechanics.resolve(data,mechanics) :
          {connections:[],pieces:[],issues:[],warnings:[]};
      }
      const hardware = data.mechanics ? analyze().pieces : [];
      const layers = [...data.instances,...hardware].map(layer);
      const cover = coverFor(sourceId,data.instances);
      function describe(id,pages) {
        if (!id) return;
        index ??= new Map(layers.map(l=>[l.instance.id,l]));
        const entry = index.get(id);
        if (!entry) return;
        const {instance} = entry;
        const [key,role] = id.split('/');
        if (role) connections ??= new Map(analyze().connections.map(j=>[j.id,j]));
        const joint = role && connections.get(key);
        // The screw leaves with the through part. The insert stays in its seat.
        const owner = joint ? (role==='insert'?joint.seat:joint.through).instance : id;
        if (data.mechanism) masses ??= new Map(data.mechanism.masses.map(({body,...m})=>[body,m]));
        const modelMass = masses?.get(id);
        const mass = modelMass || !instance.variant && pages?.[instance.part || instance.helper]?.mass || null;
        return {instance,owner,joint,role,mass,modelMass:!!modelMass};
      }
      return {model:data,sourceId,layers,cover,describe,
        get analysis() { return analyze(); },
        get bill() { return bill ??= billOfMaterials(sourceId,layers,files,references); }};
    }
    return {model,sourceId,layer,mechanics,references,resolve,neutral:resolve(model)};
  }

  function resolveModel(model,sourceId=model.id) {
    return assemblyDefinition(model,sourceId,partCatalog,variantCatalog,helperCatalog,mechanicsCatalog).neutral;
  }

  function models(records, files, variants, references, mechanics, helperAliases, previews, sourceId) {
    return Object.values(records).map(model => {
      const {id, name, description = '', instances} = model;
      const links = [['Model JSON','models/' + id + '/model.json']];
      if (id === 'robot-duo') links.unshift(['Build guide & balance control','guide:robot-duo']);
      if (id === 'robot-stride') links.unshift(['Build guide & gait','guide:robot-stride']);
      if (id === 'chick') links.unshift(['Mechanism & build notes','guide:chick'],
        ['Power & wiring','guide:chick#power']);
      if (id === 'deck9') links.unshift(['Rear view with cells','models/deck9/rear.png'],
        ['1:1 mounting template','models/deck9/mounting.svg']);
      if (id === 'deck9' && records['deck9-case'])
        links.unshift(['Compact enclosure','#view=models&model=deck9-case']);
      if (id === 'deck9-case') links.unshift(['Inside view without floor','models/deck9-case/rear.png'],
        ['Open frame instructions','#view=models&model=deck9']);
      const rat = ratModels.includes(id);
      const layout = rat && references.electronics_l9110s && l9110sLayout(id);
      if (rat) {
        const guide = ['rat01-sprint','rat01-mini'].includes(id) ? id : 'rat01';
        const page = 'guide:' + guide;
        links.unshift(['Build guide and full parts list',page],['Motor mounting',page+'#drive'],['Decor by color',page+'#decor']);
        if (layout) links.push(['L9110S fit and limits',page+'#l9110s']);
      }
      function configuration(data, {blank=false,lidar='',l9110s=false}={}) {
        const suffix=(blank?'-blank':'')+(lidar?'-lidar-'+lidar:'')+(l9110s?'-l9110s':'');
        const build=buildOptions({blank,lidar,l9110s});
        // Alternate builds can remove parts or substitute a different mesh
        // under the same ID. Only transfer definitions for retained bodies.
        if (suffix && data.mechanism) {
          const base = new Map(instances.map(b=>[b.id,b]));
          const kept = new Set(data.instances.filter(b=>sameGeometry(base.get(b.id),b)).map(b=>b.id));
          data = {...data,mechanism:{...data.mechanism,
            joints:data.mechanism.joints.filter(j=>[j.child,j.parent,j.driver].every(id=>!id || kept.has(id))),
            masses:data.mechanism.masses.filter(m=>kept.has(m.body))}};
        }
        const assembly = assemblyDefinition(data,sourceId || id,files,variants,references,mechanics);
        const {neutral} = assembly;
        const warning = data.mechanics && neutral.analysis.warnings.length ?
          'The M3 × 5.7 mm inserts are shown for layout only. The current seats need modification before installation.' : '';
        return {
          description:[warning,data.description].filter(Boolean).join(' '),
          assembly:{...assembly,helperAliases,draftId:id+suffix,build},
          bill:neutral.bill,
          files:{json:{name:id+suffix+'.json',json:data,layers:neutral.layers,cover:neutral.cover,neutral}}
        };
      }
      const original = configuration(model);
      const file = original.files.json, preview = previews?.[id];
      if (preview && preview.key === previewKey(file.layers)) file.preview = preview;
      const pod = instances.find(i => i.part === 'mount_ssd1306_044_034_020');
      let blank;
      if (rat && pod && files['plate_blank_044_034_008.obj']) {
        // Both components sit on the same pair of inserts. Keep the model ID
        // for its local variant files and give the alternate a separate draft.
        const prefix = pod.id.slice(0,-4);
        const [x,y,z] = pod.position;
        const alternate = instances.filter(i => ![prefix+'-display',prefix+'-bezel'].includes(i.id))
          .map(i => i === pod ? {...i, part:'plate_blank_044_034_008', position:[x,y,z-6]} : i);
        blank = configuration({...model, name:name+' · Blank plate', instances:alternate,
          description:'Reinforced 44 × 34 × 8 mm blanking plate on the 36 mm mounting centers of the OLED cradle.'}, {blank:true});
      }
      const summary = ({count,modified,helperCount:refs}) =>
        [count + (count === 1 ? ' part' : ' parts'), modified && modified + ' modified',
          refs + (refs === 1 ? ' reference' : ' references')].filter(Boolean).join(' · ');
      if (blank) blank.spec = summary(blank.bill);
      // Both optical stacks are through-bolted independently of the M3 joints.
      // Keep the existing cover, parts picker and draft handling for each build.
      let lidar;
      if (rat && instances.some(i => i.id === 'front-lidar-tile')) {
        links.unshift(['LiDAR installation and wiring','guide:rat01#lidar']);
        lidar = {};
        for (const mode of ['front','rear','none']) {
          const omitted = ['front','rear'].filter(end => end !== mode);
          const title = mode === 'none' ? 'No LiDAR' : mode === 'front' ? 'Front LiDAR' : 'Rear LiDAR';
          function swap(base, blank=false) {
            const data = base.assembly.model;
            const parts = data.instances.flatMap(i => {
              const end = omitted.find(e => i.id.startsWith(e+'-lidar'));
              if (!end) return [i];
              if (i.id !== end+'-lidar-tile') return [];
              // Mirror the standard upper grille across the vehicle centerline.
              const grille = instances.find(part => part.id === end+'-right-upper');
              const [x,y,z] = grille.position;
              return [{...grille,id:end+'-left-upper',position:[-x,y,z]}];
            });
            const note = title + '. Fit an orange upper grille at each unused sensor position.';
            const build = configuration({...data,instances:parts,name:data.name+' · '+title,
              description:note + (blank ? ' '+data.description : '')},{blank,lidar:mode});
            build.spec = summary(build.bill);
            return build;
          }
          lidar[mode] = swap(original);
          if (blank) lidar[mode].blank = swap(blank,true);
        }
      }
      // Apply the driver choice last, so display and LiDAR changes survive
      // and the grid doesn't build a second set of layers for every option.
      function withL9110S(base) {
        const {model:data,build:options} = base.assembly;
        const parts = data.instances.map(i => {
          if (i.helper !== 'electronics_drv8833') return i;
          const [x,y,z,angle] = layout[i.id];
          return {...i,helper:'electronics_l9110s',position:[x,y,z],rotation:[0,0,angle]};
        });
        const name = data.name+' · L9110S';
        const fit = id==='rat01-mini' ? 'Two L9110S boards, one per axle.' : 'One L9110S board for both TT motors.';
        const note = fit+' Mechanical fit only. Keep power disconnected. The wiring, program and circuit simulation assume DRV8833 drivers. Check the L9110S fit and limits before redesigning the drive.';
        const build = configuration({...data,name,instances:parts,
          description:note+(data===model ? '' : ' '+data.description)},{...parseBuild(options),l9110s:true});
        return {...build,name,spec:summary(build.bill)};
      }
      const spec = description.match(/\d+(?:\.\d+)?(?:\s*×\s*\d+(?:\.\d+)?){2}\s*mm/)?.[0];
      return {
        id, name, spec:spec || summary(original.bill), links, ...original, blank, lidar,
        ...(layout && {withL9110S,keywords:['L9110S','DRV8833']})
      };
    });
  }

  function library(key, noun, entries, aliases = []) {
    const formats = [...new Set(entries.flatMap(item => Object.keys(item.files)))].sort();
    entries.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    if (key === 'models') {
      const featured = ['chick', 'robot-duo', 'robot-stride', 'rat01-mini', 'rat01-sprint'];
      const rank = new Map(featured.map((id,i) => [id,i]));
      rank.set('cube', featured.length + 1);
      entries.sort((a,b) => (rank.get(a.id) ?? featured.length) - (rank.get(b.id) ?? featured.length));
    }
    for (const item of entries) {
      item.group ??= item.id.split(/[_-]/)[0];
      if (key === 'parts' && ['wheel','tire','glide'].includes(item.group)) {
        item.group = 'moving-parts';
        item.facetName = 'Moving Parts';
      }
      if (key === 'parts' && item.group === 'custom') item.facetName = 'Custom';
      if (key === 'parts' && item.group === 'rail') item.group = 'strut';
      if (key === 'parts' && item.group === 'retainer') item.group = 'mount';
      if (key === 'parts' && item.group === 'mount') item.facetName = 'Mounts';
      // Slot bolts and nuts belong with the profiles and in Screws & Nuts.
      item.groups = [item.group];
      if (item.group === 'aluminium-struts' && /_(bolt|nut)_/.test(item.id)) {
        item.groups.push('screw');
        item.keywords.push('Screws & Nuts');
      }
      item.search = [item.id,item.name,item.facetName,item.description,item.wiring?.type,item.wiring?.summary,
        ...(item.keywords || [])].join(' ').toLowerCase();
    }
    const label = key[0].toUpperCase()+key.slice(1);
    return {key, noun, label, param:noun.toLowerCase(), aliases, entries, formats};
  }

  function create({files = {}, descriptions = {}, wiring, assemblies = {}, variants = {}, references = {}, mechanics, previews}) {
    const helperAliases = legacyHelpers(references);
    const components = parts(files, descriptions);
    const equipment = helpers(references, wiring);
    // Both catalogs use the same helper IDs in assemblies and saved drafts.
    for (const item of equipment) {
      item.section = electronicGroups.has(item.group) ? 'electronics' : 'construction';
      item.href = '#view=' + item.section + '&helper=' + item.id;
    }
    const partById = new Map(components.map(item => [item.id,item]));
    const helperById = new Map(equipment.map(item => [item.id,item]));
    function linkPair(device, part, label, name=device?.name) {
      if (!device || !part) return;
      const target = part.href || '#view=parts&part=' + part.id;
      device.links ??= [];
      if (device.links.some(([,url]) => url === target)) return;
      device.links.unshift([label,target]);
      part.links ??= [];
      part.links.push([name,device.href || '#view=parts&part=' + device.id]);
    }
    for (const [frameId,{plates}] of Object.entries(frameInlays)) {
      const frame = partById.get(frameId);
      if (!frame) continue;
      for (const id of plates) {
        const plate = partById.get(id);
        if (!plate) continue;
        if (plate.description?.startsWith('Object Export From Tinkercad'))
          plate.description = 'Print flat. Center on the recessed ledges and glue in place.';
        const type = id.split('_')[2];
        const label = /^\d+$/.test(type) ? 'Plain' : type==='pcb' ? 'PCB' : type[0].toUpperCase()+type.slice(1);
        linkPair(frame,plate,label+' inlay · '+plate.spec,'Frame · '+frame.spec);
      }
    }
    for (const [id,accessories] of [
      ['plate_inlay_pcb_065_129_03',['plate_face-a_shelf_040_150_18','connector_pcb_m2p5_006_006_07']],
      ['plate_inlay_slots_065_129_03',['handle_bridge_020_084_032']],
      ['plate_face_vent_060_150_10',['mount_ssd1306_044_034_020','plate_blank_044_034_008']],
      ['plate_inlay_grid_065_099_03',['connector_pad_25_10_03','rail_m3_040_010_018']],
      ['plate_end_050_080_008',['mount_vl53l0x_040_020_03','decor_grille_040_020_002']],
      ['frame-r_inlay_080_120_05',['glide_front_080_013_018','plate_end_050_080_008']],
      ...['plate_inlay_dual_065_099_08','plate_inlay_sonar_065_099_08',
          'plate_inlay_triple_065_129_08','plate_inlay_six_105_135_08'].map(id =>
        [id,['mount_usb-a_030_040_03','mount_kcd1_030_040_03','mount_vl53l0x_030_030_05','plate_face-c_vent_030_040_03']])
    ]) {
      const host = partById.get(id);
      if (host) for (const part of accessories) linkPair(host,partById.get(part),part);
    }
    const wheel = partById.get('wheel_n20_038_038_014');
    if (wheel) linkPair(wheel,partById.get('tire_sport_048_048_014'),'48 mm tire','38 mm D-shaft wheel');
    // Alternative prints are linked to their counterparts without putting
    // them on a model's bill of materials.
    for (const [first,second] of [
      ['chick_cam_023_004_28','chick_cam_025_004_30'],
      ['plate_face-a_cable_040_060_02','plate_face-c_vent_040_060_02'],
      ['plate_face-c_vent_040_070_02','plate_face-c_vent_040_060_02'],
      ['plate_face-c_vent_040_070_02','plate_face-c_vent_040_080_02'],
      ['plate_face-a_usb_040_080_02','plate_face-c_vent_040_080_02'],
      ['plate_face-c_vent_040_110_02','plate_face-c_vent_040_080_02']
    ]) {
      const a = partById.get(first), b = partById.get(second);
      if (a && b) linkPair(a,b,b.name);
    }
    const badge = partById.get('decor_deck2000_080_010_002');
    if (badge) linkPair(badge,partById.get('decor_deck2000_060_008_002'),'60 × 8 mm nameplate','80 × 10 mm nameplate');
    for (const size of ['080','100','120']) {
      const frame = partById.get(`frame-s_fan_${size}_${size}_10`);
      if (frame) linkPair(frame,partById.get(`handle_${size}_25_10`),Number(size)+' mm handle',Number(size)+' mm fan frame');
    }
    linkPair(helperById.get('electronics_as5600'),helperById.get('magnet_ndfeb_diametral_006_02p5'),
      'Ø6 × 2.5 mm diametric magnet','AS5600 angle sensor');
    const holder = helperById.get('electronics_3s_18650_holder');
    const buck = helperById.get('electronics_d24v50f5');
    if (holder && buck) linkPair(buck,holder,'Example with '+holder.name,'5 V regulator · '+buck.name);
    linkPair(helperById.get('aluminium-struts_10x10_spacer_m3'),helperById.get('screw_standoff_m3_20'),
      'M3 hex standoff · 20 mm','M3 hex standoff · 8 mm');
    const pod = partById.get('mount_ssd1306_044_034_020');
    if (pod) {
      linkPair(pod,partById.get('bezel_ssd1306_030_029_004'),'Protective bezel','30° display cradle');
      linkPair(pod,partById.get('plate_blank_044_034_008'),'Blank plate','OLED alternative');
    }
    for (const entry of equipment) {
      const placement = references[entry.id].placement;
      const partner = helperById.get(references[entry.id].pairedWith);
      if (partner) {
        entry.links.unshift(['Paired with '+partner.name,partner.href]);
        entry.keywords.push(partner.name);
      }
      const guard = helperById.get(placement?.guard);
      if (guard) {
        entry.links.unshift([guard.name,guard.href]);
        guard.links.unshift([entry.name,entry.href]);
      }
      if ((placement?.socket || placement?.moving) && placement.drive) {
        for (const motor of equipment) {
          const output = references[motor.id].placement;
          if (output?.drive !== placement.drive || output.moving ||
              !['motor','servoJoint'].includes(output.kind)) continue;
          entry.links.unshift([motor.name,motor.href]);
          motor.links.push([entry.name,entry.href]);
        }
      }
      for (const [part,label] of Object.entries(placement?.relatedParts || {})) {
        linkPair(entry,partById.get(part),label);
      }
      const options = placement?.mounts || (placement?.mount ? [placement] : []);
      for (const option of options) {
        const mount = partById.get(option.mount) || helperById.get(option.mount);
        const label = option.label || 'View mount';
        linkPair(entry,mount,label);
        const adapter = helperById.get(option.adapter);
        if (adapter) linkPair(adapter,mount,label);
      }
      for (const id of placement?.mountModels || (placement?.mountModel ? [placement.mountModel] : [])) {
        const frame = assemblies[id];
        if (frame) entry.links.unshift([frame.name,'#view=models&model=' + frame.id]);
      }
    }
    linkPair(partById.get('connector_hex-60_036_040_03'),partById.get('connector_hex-120_025_052_03'),
      '120° hexagon corner','60° triangle corner');
    const tray = partById.get('mount_deck9_tray_192_145_03');
    if (tray) (tray.links ??= []).push(['1:1 mounting template','models/deck9/mounting.svg']);
    const rail = partById.get('rail_side_150_015_008');
    if (rail) {
      linkPair(rail,partById.get('plate_tt_070_150_02'),'TT motor plate','150 mm side rail');
      rail.links.push(['Wall mounting guide','guide:rat01#walls']);
    }
    const wall = partById.get('plate_tt_070_150_02');
    if (wall) {
      linkPair(wall,partById.get('mount_tt_saddle_036_027_007'),'TT gearbox saddle');
      wall.links.push(['Drive assembly guide','guide:rat01#drive']);
    }
    const edge = partById.get('connector_edge_050_030_013');
    if (edge) {
      for (const [part,label] of [['mount_ssd1306_044_034_020','OLED cradle'],
        ['plate_blank_044_034_008','Blanking plate'],['handle_bridge_020_084_032','Lift bridge']])
        linkPair(edge,partById.get(part),label,'Reversible edge connector');
    }
    const retainer = 'retainer_m3_030_010_005';
    for (const id of ['plate_end_050_080_008','plate_end_060_080_008','plate_sonar_080_050_008','plate_switch_080_050_008']) {
      const plate = partById.get(id);
      if (plate) linkPair(plate,partById.get(retainer),'Screw cover',plate.name);
    }
    // Link each design once per assembly, even when printed multiple times.
    const builds = models(assemblies, files, variants, references, mechanics, helperAliases, previews);
    for (const {id,files} of [...components,...equipment]) {
      const preview = previews?.[id];
      if (preview && preview.key === files.obj?.encoded.key) files.obj.preview = preview;
    }
    if (root && previews) {
      for (const {files} of [...builds,...components,...equipment]) {
        const file = files.json || files.obj;
        if (file?.preview) file.preview = {...file.preview,image:new URL(file.preview.image,root).href};
      }
    }
    for (const model of builds) {
      const href = '#view=models&model=' + model.id;
      for (const {part:id} of model.bill.parts) {
        const part = partById.get(id);
        if (part && (part.group === 'custom' || Object.hasOwn(frameInlays,id) || id.startsWith('plate_inlay_') ||
            id==='plate_face_vent_060_150_10' || id==='connector_pad_25_10_03' || Object.hasOwn(sharedParts,id) || id === 'plate_face-a_rim-b_120_100' ||
            /^frame-[bt]_holes-a_(080|120|220)_150_10$/.test(id) ||
            id === 'connector_edge_050_030_013' || id === 'strut_holes-b_nut-f_030_10_10' ||
            /^(mount_|glide_|decor_|rail_|connector_link_|connector_hex-|plate_face-[ac]_\w+_040_)/.test(id))) {
          (part.links ??= []).unshift([model.name,href]);
        }
      }
      const blank = partById.get('plate_blank_044_034_008');
      if (model.blank && blank) (blank.links ??= []).unshift([model.name + ' · Blank plate',href + '&panel=blank']);
      if (model.withL9110S) {
        const driver = helperById.get('electronics_l9110s');
        (driver.links ??= []).unshift([model.name+' · L9110S layout',href+'&driver=l9110s']);
      }
    }
    return {
      parts:{...library('parts', 'Part', components, ['model']), partReplacements},
      models:library('models', 'Model', builds),
      construction:{...library('construction', 'Construction', equipment.filter(item => item.section === 'construction')),
        param:'helper', helperAliases},
      electronics:{...library('electronics', 'Electronics', equipment.filter(item => item.section === 'electronics')),
        param:'helper', helperAliases}
    };
  }

  // Script tags work offline where fetch() of a neighboring file is blocked.
  // Concurrent requests for different meshes in one bundle share a single load.
  const loadBundle=src=>DeckResources.script(src,true);

  async function unpack(encoded) {
    if (!encoded) throw new Error('Missing mesh data');
    if (encoded.src) {
      const {src,key} = encoded;
      const bundle = await loadBundle(src);
      encoded = bundle[key];
      // A cached Pages script may predate the catalog that referenced it.
      if (!encoded) encoded = (await loadBundle(src+'?v='+key))[key];
      if (!encoded) throw new Error('Missing mesh in '+src);
    }
    const raw = atob(encoded);
    const bytes = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).blob();
  }

  // Export the variant's local millimeter coordinates before any assembly or
  // camera transforms. Binary STL stores a normal and three vertices per face.
  function variantSTL(obj) {
    const positions = [];
    let faces = 0;
    new THREE.OBJLoader().parse(obj).traverse(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const position = geometry.getAttribute('position');
      positions.push(position);
      faces += position.count / 3;
    });
    if (!faces || !Number.isInteger(faces)) throw new Error('Invalid variant mesh');
    const data = new DataView(new ArrayBuffer(84 + faces * 50));
    data.setUint32(80, faces, true);
    let offset = 84;
    function vector(v) {
      if (![v.x,v.y,v.z].every(Number.isFinite)) throw new Error('Invalid triangle');
      data.setFloat32(offset, v.x, true);
      data.setFloat32(offset + 4, v.y, true);
      data.setFloat32(offset + 8, v.z, true);
      offset += 12;
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const normal = new THREE.Vector3(), edge = new THREE.Vector3();
    for (const position of positions) {
      for (let i = 0; i < position.count; i += 3) {
        a.fromBufferAttribute(position, i);
        b.fromBufferAttribute(position, i + 1);
        c.fromBufferAttribute(position, i + 2);
        vector(normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize());
        vector(a);
        vector(b);
        vector(c);
        offset += 2; // Empty attribute field
      }
    }
    return new Blob([data.buffer], {type:'model/stl'});
  }

  async function read(file) {
    if (file.json) return new Blob([JSON.stringify(file.json,null,2)], {type:'application/json'});
    const blob = await unpack(file.encoded);
    return file.fromOBJ ? variantSTL(await blob.text()) : blob;
  }

  // Keep the build selection separate from any inspection or return
  // parameters. Only the build itself belongs in copies and snapshots.
  function buildOptions({blank,lidar,l9110s}) {
    return [blank && 'panel=blank',lidar && lidar!=='both' && 'lidar='+lidar,l9110s && 'driver=l9110s'].filter(Boolean).join('&');
  }
  function parseBuild(options) {
    const keys=String(options||'').split('&');
    return {blank:keys.includes('panel=blank'),lidar:keys.find(k=>/^lidar=(front|rear|none)$/.test(k))?.slice(6),
      l9110s:keys.includes('driver=l9110s')};
  }
  // Earlier snapshots saved the exact catalog build name. Resolve it
  // against the available variants once, without touching the old file
  // or guessing a motor driver from the remaining bodies of an edit.
  const buildNames=new Map();
  function snapshotBuild({model,build,name}) {
    if (build || !ratModels.includes(model) || !name) return build||'';
    const original=modelCatalog[model];
    if (!original || name===original.name) return '';
    if (!buildNames.has(model)) {
      const [item]=models([original],partCatalog,variantCatalog,helperCatalog,mechanicsCatalog);
      const names=new Map();
      for (const base of [item,...Object.values(item.lidar||{})]) {
        for (const choice of [base,base.blank].filter(Boolean)) {
          for (const {assembly} of [choice,item.withL9110S?.(choice)].filter(Boolean))
            names.set(assembly.model.name,assembly.build);
        }
      }
      buildNames.set(model,names);
    }
    return buildNames.get(model).get(name)||'';
  }
  // Snapshot provenance is data, never a destination URL. Only use a known
  // editor path, a personal ID and the same options as the build controls.
  function modelLink(assembly,pages,from) {
    const id=assembly?.model;
    const personal=DeckFiles.isDesignId(id);
    const path=personal?'user_models.html?edit='+id:pages[id]?.editor;
    if (!path) return;
    const build=personal?'':snapshotBuild(assembly);
    if (build && (!ratModels.includes(id) || build!==buildOptions(parseBuild(build)) ||
        build.includes('lidar=') && !['rat01','rat01-pack'].includes(id))) return;
    const hash=[build,DeckFiles.isDesignId(from) && 'from='+from].filter(Boolean).join('&');
    return path+(hash?'#'+hash:'');
  }
  function modelOptions(params) {
    return ['panel','lidar','driver'].filter(key=>params.has(key)).map(key=>key+'='+params.get(key)).join('&');
  }
  // Open the existing model surface. Personal files already contain their build.
  function simulationLink(viewer,build) {
    return viewer+'#'+(build?build+'&':'')+'simulate=1';
  }
  // The catalog refers to an assembly ID. The generated list supplies
  // its published build-guide filename in both the static and live views.
  function resourcePath(entries,target) {
    return target.replace(/^guide:([^#]+)/,(_,id)=>{
      const guide = entries[id]?.guide;
      if (!guide) throw Error('Missing build guide for '+id);
      return guide;
    });
  }
  function firstComponent(key,id) {
    const instances = [{id,[key]:id,position:[0,0,0],rotation:[0,0,0]}];
    const companion = key==='helper' && helperCatalog[id]?.placement?.companion;
    if (companion) instances.push({id:companion.helper,helper:companion.helper,
      position:companion.position,rotation:companion.rotation});
    return {model:{version:1,units:'mm',instances}};
  }

  // A saved fit sample can predate its classification as reference hardware.
  // Keep the instance ID, pose and any references to it in the assembly.
  function resolveFitSample(item,references) {
    if (typeof item?.part==='string' && !item.variant && !item.helper && references[item.part]?.fitSample) {
      item.helper = item.part;
      delete item.part;
    }
  }

  function validatePersonalModel({model,source,name}) {
    if (model.version!==1 || model.units!=='mm' || model.name!==name ||
        (model.description!==undefined && typeof model.description!=='string') ||
        !Array.isArray(model.instances) || !model.instances.length ||
        (model.mechanics && !DeckMechanics.validFormat(model.mechanics))) throw Error('Invalid assembly');
    const ids = new Set();
    for (const p of model.instances) {
      resolveFitSample(p,helperCatalog);
      const known = typeof p.helper==='string' ? !p.part && !p.variant && Object.hasOwn(helperCatalog,p.helper) :
        !p.helper && typeof p.part==='string' && Object.hasOwn(partCatalog,p.part+'.obj') &&
          (!p.variant || Object.hasOwn(variantCatalog,source+'/'+p.variant));
      if (!known || typeof p.id!=='string' || !/^[a-z0-9][a-z0-9_-]*$/.test(p.id) || ids.has(p.id) ||
          (p.color!=null && !/^#[0-9a-f]{6}$/i.test(p.color)) ||
          ![p.position,p.rotation].every(v=>Array.isArray(v) && v.length===3 && v.every(Number.isFinite)))
        throw Error('Invalid component '+p.id);
      ids.add(p.id);
    }
    if (Object.hasOwn(model,'mechanism')) DeckMechanism.validateModel(model);
  }

  // Keep the original variant namespace and optional lid motion. Recompute
  // the bill, resolved hardware and visible layers from the user's instances.
  function personalModel(model,source) {
    // The session freezes its source. Leave the storage record independent.
    const [item] = models([structuredClone(model)],partCatalog,variantCatalog,helperCatalog,mechanicsCatalog,
      source?.assembly.helperAliases,null,source?.id);
    item.links = [];
    item.personal = true;
    item.blank = item.lidar = null;
    item.files.json.sourceId = source?.id;
    item.spec = model.instances.length+' component'+(model.instances.length===1?'':'s');
    return item;
  }
  return {create, resolveModel, snapshot, sameGeometry, read, unpack, previewKey, resourcePath, modelOptions, parseBuild, snapshotBuild, modelLink, simulationLink, personalModel, validatePersonalModel, resolveFitSample, firstComponent, duoCover};
})();
