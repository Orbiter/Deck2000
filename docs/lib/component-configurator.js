'use strict';

// The form owns a draft, including the display units. Only a successful
// submit hands normalized base units to the host's editing session.
const DeckComponentConfigurator=(()=>{
  const scales={
    'Ω':[['Ω',0],['kΩ',3],['MΩ',6]],
    F:[['pF',-12],['nF',-9],['µF',-6],['mF',-3],['F',0]],
    W:[['mW',-3],['W',0]], A:[['mA',-3],['A',0]], V:[['mV',-3],['V',0]]
  };
  // Shift the decimal exponent before converting to Number. Multiplying
  // a rounded display value by a prefix can change the variant identity.
  function shift(value,power) {
    const [digits,exponent]=String(value).toLowerCase().split('e');
    return Number(digits+'e'+(Number(exponent||0)+power));
  }
  function scale(spec,value) {
    const units=scales[spec.unit];
    if (!units) return [spec.unit,0];
    if (!value) return units.find(([,p])=>p===(spec.unit==='F'?-6:0));
    return units.filter(([,p])=>Math.abs(value)>=10**p).at(-1)||units[0];
  }
  function summary(registry,id,values={}) {
    const fields=registry.describe(id).parameters;
    return Object.entries(fields).flatMap(([key,spec])=>{
      const value=values[key];
      if (value===undefined) return [];
      const [unit,p]=scale(spec,value);
      const text=spec.type==='component'?registry.describe(value).name||value:
        typeof value==='number'?shift(value,-p):Array.isArray(value)?value.join(', '):value;
      return [(spec.prefix||'')+text+(unit==='%'?'%':unit?' '+unit:'')];
    }).join(' · ');
  }
  function visible(registry,id,values={}) {
    return Object.entries(registry.describe(id).parameters)
      .filter(([key,spec])=>spec.showWhenEmpty!==false || values[key]!==undefined);
  }
  const available=(registry,id,values)=>visible(registry,id,values).length>0;
  function add(parent,tag,style,text) {
    const el=document.createElement(tag);
    if (style) el.className=style;
    if (text!==undefined) el.textContent=text;
    parent.append(el);
    return el;
  }
  function button(parent,text,action) {
    const el=add(parent,'button','btn',text);
    el.type='button';
    el.onclick=action;
    return el;
  }
  function illustrate(parent,visual) {
    // Hide stale markings during invalid edits without shifting the inputs.
    parent.style.visibility=visual?'visible':'hidden';
    if (!visual) return;
    parent.replaceChildren();
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox',visual.viewBox);
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',visual.description);
    // Only the registered host implementation supplies the drawing.
    svg.innerHTML=visual.svg;
    parent.append(svg);
    if (visual.bands?.length) {
      const legend=add(parent,'div','parameter-bands');
      for (const {color,name,role,value} of visual.bands) {
        const key=add(legend,'span');
        key.title=role;
        const swatch=add(key,'i');
        swatch.style.backgroundColor=color;
        add(key,'span',null,name);
        add(key,'strong',null,value);
      }
    }
    if (visual.note) add(parent,'small','parameter-hint',visual.note);
  }
  let serial=0;
  function mount(parent,registry,id,{values={},onChange}={}) {
    const def=registry.describe(id),table=def.generator.type==='selection';
    const initial={...registry.defaults(id),...values};
    const root=add(parent,'div','component-settings');
    const illustration=add(root,'div','parameter-visual');
    const inputs=add(root,'div','parameter-fields');
    const controls=[];
    for (const [key,spec] of visible(registry,id,initial)) {
      const field=add(inputs,'div','parameter-field');
      field.setAttribute('data-parameter',key);
      const name=spec.label||key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,s=>s.toUpperCase());
      const label=add(field,'label',null,name);
      const box=add(field,'div','parameter-value');
      const group='parameter-'+(++serial);
      label.htmlFor=group;
      function control(tag,type) {
        const input=add(box,tag);
        if (type) input.type=type;
        input.id=box.children.length===1?group:group+'-'+box.children.length;
        input.oninput=input.onchange=()=>refresh();
        return input;
      }
      let read,set,choices;
      if (table || spec.choices || spec.type==='boolean') {
        const select=control('select');
        let allowed;
        choices=items=>{
          if (allowed && items.length===allowed.length && items.every((x,i)=>x===allowed[i])) return;
          const previous=select.value;
          allowed=items;
          select.replaceChildren();
          select.add(new Option(spec.optional?'Unset':'Choose…',''));
          for (const item of items) {
            const text=spec.type==='component'?registry.describe(item).name||item:
              typeof item==='boolean'?item?'Yes':'No':item;
            select.add(new Option(text+(spec.unit?' '+spec.unit:''),String(item)));
          }
          select.value=items.some(v=>String(v)===previous)?previous:'';
        };
        choices(table?registry.options(id)[key].choices:spec.choices||[true,false]);
        read=()=>allowed.find(v=>String(v)===select.value);
        set=v=>{select.value=v===undefined?'':String(v);};
      } else if (spec.type==='color') {
        const color=control('input','color');
        const enabled=spec.optional?control('input','checkbox'):null;
        if (enabled) {
          enabled.setAttribute('aria-label','Use '+name);
          enabled.oninput=enabled.onchange=()=>{color.disabled=!enabled.checked;refresh();};
        }
        read=()=>color.disabled?undefined:color.value;
        set=v=>{
          if (enabled) color.disabled=!(enabled.checked=v!==undefined);
          color.value=v??'#000000';
        };
      } else {
        const vector=spec.type==='vector';
        const cells=Array.from({length:vector?spec.size:1},(_,i)=>{
          const input=control('input','number');
          input.step='any';
          input.placeholder=spec.optional?'Unset':'Required';
          if (vector) input.setAttribute('aria-label',name+' '+('XYZ'[i]||i+1));
          return input;
        });
        let unit,power=0;
        if (!vector && scales[spec.unit]) {
          unit=control('select');
          unit.setAttribute('aria-label',name+' unit');
          for (const [symbol,p] of scales[spec.unit]) unit.add(new Option(symbol,p));
          unit.oninput=null;
          unit.onchange=()=>{
            const input=cells[0],next=Number(unit.value);
            if (input.validity?.badInput) {unit.value=String(power);return;}
            if (input.value!=='') input.value=String(shift(input.value,power-next));
            power=next;
            refresh();
          };
        } else if (spec.unit) add(box,'span','parameter-unit',spec.unit);
        read=()=>{
          const numbers=cells.map(input=>input.validity?.badInput?NaN:
            input.value===''?undefined:shift(input.value,power));
          if (numbers.every(n=>n===undefined)) return;
          return vector?numbers:numbers[0];
        };
        set=value=>{
          if (unit) {
            power=scale(spec,value)[1];
            unit.value=String(power);
          }
          cells.forEach((cell,i)=>{
            const v=vector?value?.[i]:value;
            cell.value=v===undefined?'':String(shift(v,-power));
          });
        };
      }
      const presets=new Map();
      let slider;
      if (spec.slider) {
        slider=add(field,'input','parameter-slider');
        slider.type='range';
        slider.min=spec.minimum;
        slider.max=spec.maximum;
        slider.step=spec.step??(spec.type==='integer'?1:'any');
        slider.setAttribute('aria-label',name+' slider');
        slider.oninput=slider.onchange=()=>{
          const value=Number(slider.value);
          set(spec.sliderDigits===undefined?value:Number(value.toFixed(spec.sliderDigits)));
          refresh();
        };
      }
      if (spec.presets) {
        const row=add(field,'div','parameter-presets');
        row.setAttribute('role','group');
        row.setAttribute('aria-label',name+' presets');
        for (const preset of spec.presets) {
          const pick=button(row,summary(registry,id,{[key]:preset}),()=>{set(preset);refresh();});
          presets.set(preset,pick);
        }
      }
      if (spec.hint) add(field,'small','parameter-hint',spec.hint);
      const error=add(field,'small','parameter-error');
      error.id=group+'-error';
      for (const el of box.children) el.setAttribute('aria-describedby',error.id);
      controls.push({key,spec,box,error,name,read,set,choices,presets,slider});
    }
    const message=add(root,'div','parameter-summary');
    message.setAttribute('role','status');
    function refresh(submit=false) {
      const changes={},chosen={},pending=[];
      let firstError;
      for (const c of controls) {
        const {key,spec,error,box}=c;
        // A changed frame can invalidate the depth. Keep earlier choices
        // available, clear incompatible later fields and never guess a size.
        if (table) c.choices(registry.options(id,chosen)[key].choices);
        const value=c.read();
        if (c.slider && Number.isFinite(value)) {
          c.slider.value=String(value);
          c.slider.setAttribute('aria-valuetext',value+(spec.unit||''));
        }
        for (const [preset,pick] of c.presets) pick.setAttribute('aria-pressed',String(value===preset));
        error.textContent='';
        if (value===undefined) {
          if (!spec.optional) {
            pending.push(c.name);
            if (submit) error.textContent='Choose a value for '+c.name+'.';
          } else {
            if (spec.nominal) pending.push(c.name);
            if (Object.hasOwn(values,key)) changes[key]=null;
          }
        } else {
          try {
            chosen[key]=registry.input(id,key,value);
            if (JSON.stringify(value)!==JSON.stringify(values[key])) changes[key]=chosen[key];
          } catch (e) {error.textContent=e.message;}
        }
        error.hidden=!error.textContent;
        for (const el of box.children) el.setAttribute('aria-invalid',String(!error.hidden));
        if (!error.hidden) firstError??=box.firstChild;
      }
      let result;
      if (!firstError && !controls.some(c=>!c.spec.optional && chosen[c.key]===undefined)) {
        try {
          const variant=registry.resolve(id,chosen);
          result={variant,changes,unfinished:pending.length>0};
          message.textContent=pending.length?pending.join(', ')+' unset. Set before simulation.':
            table?registry.describe(variant.component).name||variant.component:
            summary(registry,id,variant.parameters)||'No values set';
        } catch (error) {message.textContent=error.message;}
      } else message.textContent=firstError?'Check the highlighted values.':'Choose '+pending.join(' and ')+'.';
      message.toggleAttribute('data-error',!!firstError);
      illustrate(illustration,result?.variant.properties?.visual);
      if (submit) firstError?.focus();
      onChange?.(result);
      return result;
    }
    function reset() {
      for (const c of controls) {
        if (table) c.choices(registry.options(id)[c.key].choices);
        c.set(initial[c.key]);
      }
      refresh();
    }
    reset();
    return {read:()=>refresh(true),reset};
  }

  function open(registry,id,{title,values,action,accept,preview}) {
    const dialog=add(document.body,'dialog','library-dialog component-configurator');
    dialog.setAttribute('aria-label','Configure '+title);
    const form=add(dialog,'form');
    form.noValidate=true;
    const heading=add(form,'div','parameter-heading');
    const image=preview && add(heading,'img');
    const text=add(heading,'div');
    add(text,'small',null,'Configure component');
    add(text,'h2',null,title);
    const body=add(form,'div','parameter-body');
    const footer=add(form,'div','parameter-actions');
    const reset=button(footer,'Reset',()=>fields.reset());
    const cancel=button(footer,'Cancel',()=>close());
    const submit=add(footer,'button','btn primary',action);
    submit.type='submit';
    const fields=mount(body,registry,id,{values,onChange:result=>{
      submit.disabled=!result;
      submit.textContent=result?.unfinished && !values?'Add unfinished':action;
      if (image) {
        const src=result && preview(result.variant.component);
        image.hidden=!src;
        if (src) {image.src=src;image.alt='';}
      }
    }});
    const error=add(body,'div','parameter-error');
    error.setAttribute('role','alert');
    let pending=false;
    function close() {
      if (pending) return;
      dialog.close();
      dialog.remove();
    }
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.oncancel=e=>{e.preventDefault();close();};
    form.onsubmit=async e=>{
      e.preventDefault();
      if (pending) return;
      const result=fields.read();
      if (!result) return;
      pending=submit.disabled=reset.disabled=cancel.disabled=body.inert=true;
      try {
        if (await accept(result)===false) throw Error('The component could not be updated. Check the editor status.');
      } catch (e) {
        error.textContent=e.message;
        pending=submit.disabled=reset.disabled=cancel.disabled=body.inert=false;
        return;
      }
      pending=false;
      close();
    };
    dialog.showModal();
    return dialog;
  }
  // Every circuit host uses the same fields. The host still owns its
  // history, autosave policy and simulation invalidation.
  function circuit(registry,title) {
    // Some templates use the nominal quantity itself as the component
    // label. Keep these in sync without rewriting descriptive or edited text.
    function patch(part,{variant,changes},label) {
      if (part.label && (label===undefined || label===part.label)) {
        const format=values=>summary(registry,part.definition,values);
        for (const key of Object.keys(changes)) {
          if (part.parameters?.[key]===undefined) continue;
          if (part.label===format({[key]:part.parameters[key]})) {
            label=format({[key]:variant.parameters[key]});
            break;
          }
          if (part.label===format(part.parameters)) label=format(variant.parameters);
        }
      }
      return {label,parameters:Object.keys(changes).length?changes:undefined};
    }
    return {
      patch,
      available:(id,values)=>available(registry,id,values),
      summary:part=>summary(registry,part.definition,part.parameters),
      insert(id,accept) {
        if (!available(registry,id)) return accept(id);
        return open(registry,id,{title:title(id),action:'Add to circuit',
          accept:({variant})=>accept(variant.definition,variant.parameters)});
      },
      mount(parent,part,onChange) {
        if (!available(registry,part.definition,part.parameters)) return;
        return mount(parent,registry,part.definition,{values:part.parameters,onChange});
      },
      edit(part,dispatch) {
        if (!available(registry,part.definition,part.parameters)) return;
        return open(registry,part.definition,{title:(part.label||title(part.definition))+' · '+part.id,
          values:part.parameters||{},action:'Apply',accept:result=>
            !Object.keys(result.changes).length || dispatch(edits=>edits.updateComponent(part.id,patch(part,result)))});
      }
    };
  }
  // Keep the exact Add action and the existing search and facet counts.
  // A family action opens with the card's current variant selected.
  function models(catalogs,helpers,preview,accept) {
    const families=DeckComponentGenerators.modelFamilies(helpers);
    const registry=DeckComponentGenerators.catalog(catalogs,families);
    const members=new Map();
    for (const family of families) for (const row of family.variants)
      members.set(row.component,{family,values:row.parameters});
    const prepared=new WeakSet();
    function prepare({item,el}) {
      if (prepared.has(el) || !members.has(item.id)) return;
      const {family,values}=members.get(item.id);
      const choose=button(el.querySelector('.details'),'Choose size…',()=>open(registry,family.id,{
        title:family.name,values,action:'Add to model',preview,accept:({variant})=>accept(variant)
      }));
      choose.className='btn choose-variant';
      choose.setAttribute('aria-haspopup','dialog');
      choose.setAttribute('aria-label','Choose size for '+item.name);
      prepared.add(el);
    }
    return {prepare,add:item=>accept(registry.resolve(item.id))};
  }
  return Object.freeze({available,summary,mount,open,circuit,models});
})();
