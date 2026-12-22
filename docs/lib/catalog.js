'use strict';

// Translate the offline catalogs into one interface. The browser only needs
// metadata, available downloads and an optional set of placed mesh layers.
const DeckCatalog = (() => {
  function dimensions(id) {
    const suffix = id.match(/(?:_\d+)+$/)?.[0];
    return suffix ? suffix.slice(1).split('_').map(Number).join(' × ') + ' mm' : '';
  }

  function parts(files, descriptions) {
    const entries = new Map();
    for (const [name, encoded] of Object.entries(files)) {
      const match = name.match(/^(.+)\.(obj|stl)$/i);
      if (!match) continue;
      const id = match[1], format = match[2].toLowerCase();
      if (!entries.has(id)) entries.set(id, {id, name:id, spec:dimensions(id), description:descriptions[id], files:{}});
      const file = {name, encoded, editable:format === 'obj'};
      if (id.startsWith('decor_pip_')) {
        entries.get(id).name = 'PIP · Nameplate';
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

  const electronicGroups = new Set(['connector','displays','power','controllers','motor','electronics','fan','emitter']);

  function helperFile(id, item) {
    const encoded = item.detailObj || item.obj;
    const instance = {id, position:[0,0,0], rotation:item.previewRotation || [0,0,0],
      color:item.color, defaultColor:'#bc793e'};
    if (item.detailObj || (item.facet || id.split('_')[0]) === 'screw') {
      // Show the drive and the flanks together, or look into the threaded bore.
      instance.fastener = true;
      const spacer = id === 'aluminium-struts_10x10_spacer_m3';
      if (!spacer && !id.startsWith('insert_')) instance.color = '#b4c1ce';
      if (spacer) instance.rotation = [0,-43,10];
      else if (id.startsWith('screw_standoff_')) instance.rotation = [0,143,12];
      else if (/^(screw_|.*_(bolt|axle)_)/.test(id)) instance.rotation = [0,130,6];
      else if (id.endsWith('_nut_eye_m3')) instance.rotation = [150,0,15];
      else if (/_nut_(cap|lock)_/.test(id)) instance.rotation = [170,0,15];
      else if (!id.startsWith('insert_')) instance.rotation = [-10,0,12];
    }
    return {name:id + '.obj', encoded, layers:[{encoded,instance}]};
  }

  function helpers(records, wiring) {
    return Object.entries(records).map(([id, item]) => ({
      id, name:item.name, spec:item.spec || dimensions(id), description:item.description,
      wiring:wiring?.profile(id),
      group:item.facet || id.split('_')[0], facetName:item.facetName, keywords:Object.keys(item.articles || {}),
      details:[item.credit, item.changes],
      links:[[item.primary ? 'Article ' + item.primary : 'Source',item.source],
        ...Object.entries(item.articles || {}).filter(([sku]) => sku !== item.primary)
          .map(([sku,url]) => ['Also in ' + sku,url]),
        [item.license,'helpers/' + (item.licenseId || id) + '.LICENSE.txt']],
      files:{obj:helperFile(id,item)}
    }));
  }

  // Early 10x10 links and drafts used the supplier's domain label as a prefix.
  // Only migrate known article references. Unrelated or unknown IDs stay intact.
  function legacyHelpers(records) {
    const aliases = new Map();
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

  // Count the same layers as the viewer, including hardware resolved from joints.
  // A placement or preview color never changes the file needed for printing.
  // Old bookmarks open the corresponding tile. Never substitute a different
  // size in a model or a saved assembly.
  const trimReplacements = new Map();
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
    for (const id of old) trimReplacements.set('decor_'+id,'decor_'+part);
  }

  function billOfMaterials(modelId, layers, files, references) {
    const parts = new Map(), helpers = new Map();
    let count = 0, modified = 0, helperCount = 0;
    for (const {instance, encoded} of layers) {
      const {part, variant, helper} = instance;
      if (helper) {
        helperCount++;
        if (!helpers.has(helper)) {
          helpers.set(helper, {id:helper, name:references[helper]?.name || helper, quantity:0});
        }
        helpers.get(helper).quantity++;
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
        parts.set(key, {part, variant, file, quantity:0, decor, colors:decor ? new Map() : null});
      }
      const row = parts.get(key);
      row.quantity++;
      if (row.colors) {
        row.colors.set(instance.color,(row.colors.get(instance.color) || 0) + 1);
      }
    }
    const sorted = rows => [...rows.keys()].sort().map(key => rows.get(key));
    return {parts:sorted(parts), helpers:sorted(helpers), count, modified, helperCount};
  }

  // Invalidate a still when an instance, finish, variant or generated fastener changes.
  function previewKey(layers) {
    const data = JSON.stringify(layers.map(({instance,encoded})=>[instance,encoded?.key]));
    let hash = 2166136261;
    for (let i=0;i<data.length;i++) hash = Math.imul(hash ^ data.charCodeAt(i),16777619);
    return (hash >>> 0).toString(16);
  }

  function models(records, files, variants, references, mechanics, helperAliases, previews) {
    return Object.values(records).map(model => {
      const {id, name, description = '', instances} = model;
      const layer = instance => ({
        instance:!instance.color && references[instance.helper]?.color ?
          {...instance,color:references[instance.helper].color} : instance,
        encoded:instance.helper ? references[instance.helper]?.obj :
          instance.variant ? variants[id + '/' + instance.variant] : files[instance.part + '.obj']
      });
      const links = [['Model JSON','models/' + id + '/model.json']];
      if (id === 'chick') links.unshift(['Mechanism & build notes','models/chick/index.html'],
        ['Power & wiring','models/chick/index.html#power']);
      if (id === 'deck9') links.unshift(['Rear view with cells','models/deck9/rear.png'],
        ['1:1 mounting template','models/deck9/mounting.svg']);
      if (id === 'deck9' && records['deck9-case'])
        links.unshift(['Compact enclosure','#view=models&model=deck9-case']);
      if (id === 'deck9-case') links.unshift(['Inside view without floor','models/deck9-case/rear.png'],
        ['Open frame instructions','#view=models&model=deck9']);
      const motion = id === 'rat01-mini' ? 'explode' :
        ['rat01','rat01-pack','rat01-deck','rat01-sprint'].includes(id) ? 'lid' : null;
      if (motion) {
        const guide = ['rat01-sprint','rat01-mini'].includes(id) ? id : 'rat01';
        const page = 'models/' + guide + '/index.html';
        links.unshift(['Build guide and full parts list',page],['Motor mounting',page+'#drive'],['Decor by color',page+'#decor']);
      }
      if (id === 'rat01-deck') links.unshift(['Test deck hardware','models/rat01/index.html#test-deck']);
      const resolved = model.mechanics && DeckMechanics.resolve(model,mechanics);
      const hardware = resolved?.pieces || [];
      function configuration(data, suffix = '') {
        const layers = [...data.instances,...hardware].map(layer);
        return {
          assembly:{model:data, layer, mechanics, references, helperAliases, draftId:id+suffix},
          bill:billOfMaterials(id, layers, files, references),
          files:{json:{name:id+suffix+'.json', json:data, layers, motion}}
        };
      }
      const original = configuration(model);
      const file = original.files.json, preview = previews?.[id];
      if (preview && preview.key === previewKey(file.layers)) file.preview = preview;
      const pod = instances.find(i => i.part === 'mount_ssd1306_044_034_020');
      let blank;
      if (motion && pod && files['plate_blank_044_034_006.obj']) {
        // Both components sit on the same pair of inserts. Keep the model ID
        // for its local variant files and give the alternate a separate draft.
        const prefix = pod.id.slice(0,-4);
        const [x,y,z] = pod.position;
        const alternate = instances.filter(i => ![prefix+'-display',prefix+'-bezel'].includes(i.id))
          .map(i => i === pod ? {...i, part:'plate_blank_044_034_006', position:[x,y,z-7]} : i);
        blank = configuration({...model, name:name+' · Blank plate', instances:alternate,
          description:'Flat 44 × 34 mm blanking plate on the same two mounting centers as the OLED cradle. The M3 × 5.7 mm inserts require revised seats.'}, '-blank');
      }
      const summary = ({count,modified,helperCount:refs}) =>
        [count + (count === 1 ? ' part' : ' parts'), modified + ' modified',
          refs + (refs === 1 ? ' reference' : ' references')].join(' · ');
      if (blank) blank.spec = summary(blank.bill);
      const spec = description.match(/\d+(?:\.\d+)?(?:\s*×\s*\d+(?:\.\d+)?){2}\s*mm/)?.[0];
      const warning = resolved?.warnings?.length ?
        'The M3 × 5.7 mm inserts are shown for layout only. The current seats need modification before installation.' : '';
      return {
        id, name, description:[warning,description].filter(Boolean).join(' '), spec:spec || summary(original.bill), links, ...original, blank
      };
    });
  }

  function library(key, noun, entries, aliases = []) {
    const formats = [...new Set(entries.flatMap(item => Object.keys(item.files)))].sort();
    entries.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    for (const item of entries) {
      item.group ??= item.id.split(/[_-]/)[0];
      if (key === 'parts' && ['wheel','tire','glide'].includes(item.group)) {
        item.group = 'moving-parts';
        item.facetName = 'Moving Parts';
      }
      if (key === 'parts' && item.group === 'chick') item.facetName = 'PIP · Chick';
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
    function linkPair(device, part, label, name=device.name) {
      if (!part) return;
      const target = '#view=parts&part=' + part.id;
      device.links ??= [];
      if (device.links.some(([,url]) => url === target)) return;
      device.links.unshift([label,target]);
      part.links ??= [];
      part.links.push([name,device.href || '#view=parts&part=' + device.id]);
    }
    const wheel = partById.get('wheel_n20_038_038_014');
    if (wheel) linkPair(wheel,partById.get('tire_sport_048_048_014'),'48 mm tire','38 mm D-shaft wheel');
    const badge = partById.get('decor_deck2000_080_010_002');
    if (badge) linkPair(badge,partById.get('decor_deck2000_060_008_002'),'60 × 8 mm nameplate','80 × 10 mm nameplate');
    for (const size of ['080','100','120']) {
      const frame = partById.get(`frame-s_fan_${size}_${size}_10`);
      if (frame) linkPair(frame,partById.get(`handle_${size}_25_10`),Number(size)+' mm handle',Number(size)+' mm fan frame');
    }
    const pod = partById.get('mount_ssd1306_044_034_020');
    if (pod) {
      linkPair(pod,partById.get('bezel_ssd1306_030_029_004'),'Protective bezel','30° display cradle');
      linkPair(pod,partById.get('plate_blank_044_034_006'),'Blank plate','OLED alternative');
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
        const mount = partById.get(option.mount);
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
    const rail = partById.get('rail_side_150_015_006');
    if (rail) {
      linkPair(rail,partById.get('plate_face-a_vent_080_150_02'),'Vent panel blank','150 mm side rail');
      rail.links.push(['Wall mounting guide','models/rat01/index.html#walls']);
    }
    const retainer = 'retainer_m3_030_010_005';
    for (const id of ['plate_end_060_080_008','plate_sonar_080_050_007','plate_switch_080_050_006']) {
      const plate = partById.get(id);
      if (plate) linkPair(plate,partById.get(retainer),'Screw cover',plate.name);
    }
    // A mount can be reused without the device it was originally designed for.
    for (const model of Object.values(assemblies)) {
      const mounts = new Set(model.instances.map(item => item.part)
        .filter(id => id?.startsWith('mount_') || id?.startsWith('glide_') || id?.startsWith('decor_') || id?.startsWith('rail_') ||
          id?.startsWith('chick_') || id?.startsWith('connector_hex-') || id === retainer));
      for (const id of mounts) {
        const part = partById.get(id);
        if (part) (part.links ??= []).unshift([model.name,'#view=models&model=' + model.id]);
      }
    }
    return {
      parts:{...library('parts', 'Part', components, ['model']), trimReplacements},
      models:library('models', 'Model', models(assemblies, files, variants, references, mechanics, helperAliases, previews)),
      construction:{...library('construction', 'Construction', equipment.filter(item => item.section === 'construction')),
        param:'helper', helperAliases},
      electronics:{...library('electronics', 'Electronics', equipment.filter(item => item.section === 'electronics')),
        param:'helper', helperAliases}
    };
  }

  // Script tags work offline where fetch() of a neighboring file is blocked.
  // Concurrent requests for different meshes in one bundle share a single load.
  const bundles = new Map();
  function loadBundle(src) {
    if (!bundles.has(src)) {
      const promise = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.onload = script.onerror = () => {
          script.remove();
          if (script.meshes) resolve(script.meshes);
          else reject(new Error('Could not load '+src));
        };
        script.src = src;
        document.head.append(script);
      });
      bundles.set(src,promise);
      promise.catch(() => bundles.delete(src));
    }
    return bundles.get(src);
  }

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

  return {create, read, unpack, previewKey};
})();
