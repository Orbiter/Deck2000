'use strict';

// Translate the offline catalogs into one interface. The browser only needs
// metadata, available downloads and an optional set of placed mesh layers.
const DeckCatalog = (() => {
  function dimensions(id) {
    const suffix = id.match(/(?:_\d+)+$/)?.[0];
    return suffix ? suffix.slice(1).split('_').map(Number).join(' × ') + ' mm' : '';
  }

  function parts(files) {
    const entries = new Map();
    for (const [name, encoded] of Object.entries(files)) {
      const match = name.match(/^(.+)\.(obj|stl)$/i);
      if (!match) continue;
      const id = match[1], format = match[2].toLowerCase();
      if (!entries.has(id)) entries.set(id, {id, name:id, spec:dimensions(id), files:{}});
      entries.get(id).files[format] = {name, encoded, editable:format === 'obj'};
    }
    return [...entries.values()];
  }

  function helpers(records) {
    return Object.entries(records).map(([id, item]) => ({
      id, name:item.name, spec:item.spec || dimensions(id), description:item.description,
      group:item.facet, facetName:item.facetName, keywords:Object.keys(item.articles || {}),
      details:[item.credit, item.changes],
      links:[[item.primary ? 'Article ' + item.primary : 'Source',item.source],
        ...Object.entries(item.articles || {}).filter(([sku]) => sku !== item.primary)
          .map(([sku,url]) => ['Also in ' + sku,url]),
        [item.license,'helpers/' + (item.licenseId || id) + '.LICENSE.txt']],
      files:{obj:{
        name:id + '.obj', encoded:item.obj,
        layers:[{encoded:item.obj, instance:{id, position:[0,0,0], rotation:item.previewRotation || [0,0,0], color:item.color, defaultColor:'#bc793e'}}]
      }}
    }));
  }

  // Early 10x10 links and drafts used the supplier's domain label as a prefix.
  // Only migrate known article references. Unrelated or unknown IDs stay intact.
  function legacyHelpers(records) {
    const aliases = new Map();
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
        parts.set(key, {part, variant, file, quantity:0});
      }
      parts.get(key).quantity++;
    }
    const sorted = rows => [...rows.keys()].sort().map(key => rows.get(key));
    return {parts:sorted(parts), helpers:sorted(helpers), count, modified, helperCount};
  }

  function models(records, files, variants, references, mechanics, helperAliases) {
    return Object.values(records).map(model => {
      const {id, name, description = '', instances} = model;
      const layer = instance => ({
        instance:!instance.color && references[instance.helper]?.color ?
          {...instance,color:references[instance.helper].color} : instance,
        encoded:instance.helper ? references[instance.helper]?.obj :
          instance.variant ? variants[id + '/' + instance.variant] : files[instance.part + '.obj']
      });
      const hardware = model.mechanics ? DeckMechanics.resolve(model,mechanics).pieces : [];
      const layers = [...instances,...hardware].map(layer);
      const bill = billOfMaterials(id, layers, files, references);
      const {count, modified, helperCount:refs} = bill;
      const summary = [count + (count === 1 ? ' part' : ' parts'), modified + ' modified',
        refs + (refs === 1 ? ' helper' : ' helpers')].join(' · ');
      const spec = description.match(/\d+(?:\.\d+)?(?:\s*×\s*\d+(?:\.\d+)?){2}\s*mm/)?.[0];
      return {
        id, name, description, assembly:{model, layer, mechanics, references, helperAliases}, spec:spec || summary,
        bill, links:[['Model JSON','models/' + id + '/model.json']],
        files:{json:{name:id + '.json', json:model, layers}}
      };
    });
  }

  function library(key, noun, entries, aliases = []) {
    const formats = [...new Set(entries.flatMap(item => Object.keys(item.files)))].sort();
    entries.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    for (const item of entries) {
      item.group ??= key === 'helpers' ? item.id.split('_')[0] : item.id.split(/[_-]/)[0];
      if (key === 'parts' && item.group === 'mount') item.facetName = 'Mounts';
      item.search = [item.id,item.name,item.facetName,...(item.keywords || [])].join(' ').toLowerCase();
    }
    return {key, noun, param:noun.toLowerCase(), aliases, entries, formats};
  }

  function create({files = {}, assemblies = {}, variants = {}, references = {}, mechanics}) {
    const helperAliases = legacyHelpers(references);
    const components = parts(files);
    const equipment = helpers(references);
    for (const entry of equipment) {
      const placement = references[entry.id].placement;
      if (placement?.socket && placement.drive) {
        for (const motor of equipment) {
          const output = references[motor.id].placement;
          if (output?.kind !== 'motor' || output.drive !== placement.drive) continue;
          entry.links.unshift([motor.name,'#view=helpers&helper=' + motor.id]);
          motor.links.push([entry.name,'#view=helpers&helper=' + entry.id]);
        }
      }
      const options = placement?.mounts || (placement?.mount ? [placement] : []);
      for (const option of options) {
        const mount = components.find(p => p.id === option.mount);
        if (!mount) continue;
        entry.links.unshift([option.label || 'View mount','#view=parts&part=' + mount.id]);
        mount.links ??= [];
        mount.links.push([entry.name,'#view=helpers&helper=' + entry.id]);
        if (option.adapter && references[option.adapter]) {
          mount.links.push([references[option.adapter].name,'#view=helpers&helper=' + option.adapter]);
          equipment.find(e => e.id === option.adapter).links.push([option.label,'#view=parts&part=' + mount.id]);
        }
      }
    }
    return {
      parts:library('parts', 'Part', components, ['model']),
      models:library('models', 'Model', models(assemblies, files, variants, references, mechanics, helperAliases)),
      helpers:{...library('helpers', 'Helper', equipment), helperAliases}
    };
  }

  async function unpack(encoded) {
    if (!encoded) throw new Error('Missing mesh data');
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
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

  return {create, read, unpack};
})();
