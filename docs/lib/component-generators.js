'use strict';

// Definitions describe families. A resolution is an immutable selection,
// never a placed instance. Keep meshes, user files and the DOM out of here.
const DeckComponentGenerators=(()=>{
  const own=Object.hasOwn;
  const record=value=>Object.prototype.toString.call(value)==='[object Object]';
  const numeric=type=>type==='number' || type==='integer';
  const types=new Set(['number','integer','boolean','choice','color','vector','component','pattern']);
  function check(test,message) {
    if (!test) throw Error(message);
  }
  // Copy across realms. Never freeze the catalog or an editor's input.
  function snapshot(value) {
    if (Array.isArray(value)) return Object.freeze(value.map(snapshot));
    if (record(value)) return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([k,v])=>[k,snapshot(v)])));
    check(value===null || ['string','boolean'].includes(typeof value) || Number.isFinite(value),
      'Expected serializable component data.');
    return value;
  }
  function normalize(key,spec,value) {
    const invalid='Invalid value for '+(spec.label||key)+(spec.unit?' ('+spec.unit+')':'')+'.';
    const number=n=>{
      check(Number.isFinite(n) && (spec.type!=='integer' || Number.isSafeInteger(n)),invalid);
      check(!(n<spec.minimum || n<=spec.exclusiveMinimum || n>spec.maximum),
        invalid+(spec.exclusiveMinimum===0?' Enter a positive number'+
          (spec.maximum!==undefined?' up to '+spec.maximum:'')+'.':''));
      if (spec.step!==undefined) {
        const steps=(n-(spec.minimum??0))/spec.step;
        check(Number.isFinite(steps) && Math.abs(steps-Math.round(steps))<1e-8,invalid);
      }
      return Object.is(n,-0)?0:n;
    };
    if (numeric(spec.type)) value=number(value);
    else if (spec.type==='vector') {
      check(Array.isArray(value) && value.length===spec.size,invalid);
      value=Array.from(value,number);
    } else if (spec.type==='boolean') check(typeof value==='boolean',invalid);
    else if (spec.type==='color') {
      check(typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value),invalid);
      value=value.toLowerCase();
    } else check(typeof value==='string' && value.length>0,invalid);
    if (spec.choices) check(spec.choices.includes(value),invalid);
    return value;
  }
  function fields(def,values,partial=false) {
    check(record(values),'Expected parameters for '+def.id+'.');
    for (const key of Object.keys(values))
      check(own(def.parameters,key),'Unknown parameter '+key+' for '+def.id+'.');
    // Ordering and base units are independent of form order and locale.
    const result={};
    for (const key of Object.keys(def.parameters).sort()) {
      const field=def.parameters[key];
      if (own(values,key)) result[key]=normalize(key,field,values[key]);
      else if (!partial && own(field,'default')) result[key]=field.default;
      else check(partial || field.optional,'Missing parameter '+key+' for '+def.id+'.');
    }
    return snapshot(result);
  }
  function validateField(key,field) {
    const invalid='Invalid parameter definition '+key+'.';
    check(/^[A-Za-z][A-Za-z0-9_]*$/.test(key) && record(field) && types.has(field.type),invalid);
    if (own(field,'optional')) check(typeof field.optional==='boolean',invalid);
    for (const limit of ['minimum','exclusiveMinimum','maximum','step']) if (own(field,limit))
      check((numeric(field.type) || field.type==='vector') && Number.isFinite(field[limit]),invalid);
    check(!(field.step<=0 || field.minimum>field.maximum || field.exclusiveMinimum>=field.maximum),invalid);
    if (field.type==='vector') check(Number.isSafeInteger(field.size) && field.size>0,invalid);
    if (own(field,'choices') || ['choice','component','pattern'].includes(field.type)) {
      check(field.type!=='vector' && Array.isArray(field.choices) && field.choices.length &&
        new Set(field.choices).size===field.choices.length,invalid);
      for (const choice of field.choices) normalize(key,field,choice);
    }
    if (own(field,'default')) field.default=normalize(key,field,field.default);
    if (field.slider) check(numeric(field.type) && !field.choices && Number.isFinite(field.minimum) &&
      Number.isFinite(field.maximum) && field.minimum<field.maximum,invalid);
    if (own(field,'sliderDigits')) check(field.slider && Number.isInteger(field.sliderDigits) &&
      field.sliderDigits>=0 && field.sliderDigits<=15,invalid);
    if (own(field,'presets')) {
      check(numeric(field.type) && Array.isArray(field.presets) && field.presets.length &&
        new Set(field.presets).size===field.presets.length,invalid);
      for (const preset of field.presets) normalize(key,field,preset);
    }
  }
  function create(records,implementations={}) {
    const definitions=new Map(), selections=new Map(), builders=new Map();
    function describe(id) {
      check(definitions.has(id),'Unknown component '+id+'.');
      return definitions.get(id);
    }
    for (const item of records) {
      const {id,generator={type:'fixed',version:1},parameters={}}=item;
      check(typeof id==='string' && id && !definitions.has(id),'Invalid or duplicate component '+id+'.');
      const {type,version,implementation}=generator;
      check(['fixed','selection','parametric'].includes(type) && Number.isSafeInteger(version) && version>0,
        'Invalid generator for '+id+'.');
      check(record(parameters) && (type==='fixed')===!Object.keys(parameters).length,
        'Invalid parameters for '+id+'.');
      const specs={};
      for (const [key,value] of Object.entries(parameters)) {
        const field={...value};
        validateField(key,field);
        specs[key]=field;
      }
      if (type==='parametric') {
        // Only the host registers code. A saved design supplies values only.
        check(typeof implementation==='string' && own(implementations,implementation) &&
          typeof implementations[implementation]==='function','Unknown generator for '+id+'.');
        builders.set(id,implementations[implementation]);
      }
      definitions.set(id,snapshot({...item,generator,parameters:specs}));
    }
    for (const def of definitions.values()) {
      for (const field of Object.values(def.parameters)) {
        if (field.type==='component') field.choices.forEach(describe);
      }
      if (def.generator.type!=='selection') continue;
      const rows=new Map();
      check(Array.isArray(def.variants) && def.variants.length,'Missing variants for '+def.id+'.');
      const inputs=Object.entries(def.parameters);
      check(inputs.every(([,field])=>!field.optional && field.type!=='vector'),
        'Selections need required scalar parameters for '+def.id+'.');
      for (const row of def.variants) {
        const target=describe(row.component);
        check(target.generator.type==='fixed' && target.reference===def.reference,
          'Invalid selection target '+row.component+'.');
        check(record(row.parameters) && inputs.every(([key])=>own(row.parameters,key)),
          'Incomplete selection for '+def.id+'.');
        const values=fields(def,row.parameters),key=JSON.stringify(values);
        check(!rows.has(key),'Duplicate selection for '+def.id+'.');
        rows.set(key,{component:target.id,parameters:values});
      }
      check([...rows.values()].some(row=>inputs.every(([key,field])=>
        !own(field,'default') || row.parameters[key]===field.default)),
        'Unavailable default combination for '+def.id+'.');
      selections.set(def.id,rows);
    }
    // Validate a single unfinished form field without requiring its siblings.
    const input=(id,key,value)=>fields(describe(id),{[key]:value},true)[key];
    const defaults=id=>snapshot(Object.fromEntries(Object.entries(describe(id).parameters)
      .filter(([,field])=>own(field,'default')).map(([key,field])=>[key,field.default])));
    // For a table-backed family each picker is constrained by all the
    // other selections. Never assume every combination is manufactured.
    function options(id,chosen={}) {
      const def=describe(id),partial=fields(def,chosen,true),rows=selections.get(id);
      if (!rows) return def.parameters;
      return snapshot(Object.fromEntries(Object.entries(def.parameters).map(([key,field])=>{
        const matches=[...rows.values()].filter(row=>Object.entries(partial)
          .every(([other,v])=>other===key || row.parameters[other]===v));
        return [key,{...field,choices:[...new Set(matches.map(row=>row.parameters[key]))]}];
      })));
    }
    function validate(id,values={},version) {
      const def=describe(id);
      check(version===undefined || version===def.generator.version,'Unsupported generator version for '+id+'.');
      const parameters=fields(def,values);
      if (selections.has(id)) check(selections.get(id).has(JSON.stringify(parameters)),
        'Unavailable combination for '+id+'.');
      return parameters;
    }
    // Null clears an optional field. Removing a required value must never
    // silently select a different physical part through its default.
    function patch(id,previous,changes,version) {
      const def=describe(id),values={...previous};
      check(record(changes),'Expected parameter changes for '+id+'.');
      for (const [key,value] of Object.entries(changes)) {
        check(own(def.parameters,key),'Unknown parameter '+key+' for '+id+'.');
        if (value===null) {
          check(def.parameters[key].optional,'Missing parameter '+key+' for '+id+'.');
          delete values[key];
        } else values[key]=value;
      }
      return validate(id,values,version);
    }
    const keyOf=(def,parameters)=>JSON.stringify([def.id,def.generator.version,parameters]);
    const propertiesOf=(def,parameters)=>builders.has(def.id)?snapshot(builders.get(def.id)(parameters,def)):undefined;
    // Older personal circuits can contain values outside the current field
    // limits. Keep them visible for repair without generating false markings.
    function preview(id,values) {
      const def=describe(id);
      let parameters;
      try {parameters=validate(id,values);}
      catch (error) {return {caption:'!',description:error.message};}
      return propertiesOf(def,parameters)?.visual;
    }
    function resolve(id,values,version) {
      const def=describe(id),parameters=validate(id,values,version);
      const component=selections.get(id)?.get(JSON.stringify(parameters)).component??id;
      const revision=def.generator.version;
      const identity=keyOf(def,parameters);
      const properties=propertiesOf(def,parameters);
      return Object.freeze({definition:id,version:revision,component,reference:def.reference,
        parameters,identity,properties});
    }
    return Object.freeze({describe,defaults,options,input,validate,patch,resolve,preview,
      identity:(id,values,version)=>keyOf(describe(id),validate(id,values,version))});
  }

  // Keep the existing part, helper and assembly IDs as the asset handles.
  // Do not copy meshes, measurements, poses or placement rules into variants.
  function catalog(libraries,families=[],implementations) {
    const fixed=Object.values(libraries).flatMap(({key,param,entries})=>
      entries.map(({id,name})=>({id,name,section:key,reference:param})));
    return create([...fixed,...families],implementations);
  }

  // Only actual catalog rows can be selected. Keep both frame dimensions
  // together so a rectangular fan never masquerades as a square frame.
  function modelFamilies(helpers) {
    const variants=Object.entries(helpers).filter(([,h])=>h.placement?.kind==='fan')
      .map(([component,{placement:{size:[w,h,depth]}}])=>
        ({component,parameters:{frame:w+' × '+h,depth}}));
    if (!variants.length) return [];
    variants.sort((a,b)=>a.parameters.frame.localeCompare(b.parameters.frame,'en',{numeric:true}) ||
      a.parameters.depth-b.parameters.depth);
    return [{id:'axial-fans',name:'Axial fan',reference:'helper',generator:{type:'selection',version:1},
      parameters:{frame:{type:'choice',label:'Frame',unit:'mm',
        choices:[...new Set(variants.map(row=>row.parameters.frame))]},
        depth:{type:'integer',label:'Depth',unit:'mm'}},variants}];
  }

  const circuitsByLibrary=new WeakMap();
  function circuits(library) {
    // Test boards and extensions may be registered after the first edit.
    // A replacement must neither inherit the old inputs nor leave a removed ID usable.
    const cached=circuitsByLibrary.get(library),entries=Object.entries(library.definitions);
    if (cached && cached.entries.size===entries.length &&
        entries.every(([id,entry])=>cached.entries.get(id)===entry)) return cached.registry;
    const records=entries.map(([id,entry])=>{
      const record={id,reference:'definition'};
      const regulator=entry.fixedRegulator;
      const parameters=regulator?{outputV:{type:'number',label:'Fixed module version',unit:'V',
        hint:'Choose the voltage printed on the module. The input supply and wiring stay unchanged. The reference test uses 3.3 V only.',
        choices:regulator.outputsV,
        default:regulator.defaultV}}:entry.parameters;
      if (parameters) {
        record.generator=entry.generator||{type:'parametric',version:1,implementation:'electrical'};
        record.parameters=parameters;
      }
      return record;
    });
    const registry=create(records,{
      electrical:values=>({electrical:values}),
      potentiometer:values=>(typeof module==='undefined'?DeckPotentiometer:require('./potentiometer.js')).generate(values),
      axialResistor:values=>(typeof module==='undefined'?DeckAxialResistor:require('./axial-resistor.js')).generate(values)
    });
    circuitsByLibrary.set(library,{registry,entries:new Map(entries)});
    return registry;
  }
  return Object.freeze({create,catalog,modelFamilies,circuits});
})();
if (typeof module!=='undefined') module.exports=DeckComponentGenerators;
