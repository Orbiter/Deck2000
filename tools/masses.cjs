'use strict';

const input=require('../docs/masses.json');
const prints=require('./print_masses.cjs').calculate(input);
const masses={...input,items:prints.items};

// Only the set itself can inherit the measured status of a combined weighing.
function validate(data,ids) {
  function check(mass,label) {
    if (!Number.isFinite(mass?.grams) || mass.grams<=0 ||
        !['measured','estimated'].includes(mass.status))
      throw Error('Expected positive grams and measured or estimated status for '+label);
    if (mass.note!==undefined && (typeof mass.note!=='string' || !mass.note.trim()))
      throw Error('Expected a nonempty measurement note for '+label);
    if (mass.printed!==undefined && typeof mass.printed!=='boolean')
      throw Error('Expected a boolean printed flag for '+label);
  }
  if (data.version!==1 || !data.items || Array.isArray(data.items) ||
      typeof data.items!=='object' || !Array.isArray(data.combinations)) throw Error('Invalid mass catalog');
  function known(id) {
    if (!ids.has(id)) throw Error('Unknown mass catalog component '+id);
  }
  for (const [id,mass] of Object.entries(data.items)) {
    known(id);
    check(mass,id);
  }
  // Keep a weighing with an unresolved identity off every component and out of simulation.
  if (data.unmatched!==undefined) {
    if (!Array.isArray(data.unmatched)) throw Error('Expected an array of unmatched weighings');
    for (const entry of data.unmatched) {
      check(entry,entry?.name);
      if (typeof entry.name!=='string' || !entry.name.trim() || !entry.note || entry.status!=='measured')
        throw Error('An unmatched weighing needs a name, note and measured status');
    }
  }
  const seen=new Set();
  for (const group of data.combinations) {
    check(group,group?.name);
    if ('allocateByVolume' in group && typeof group.allocateByVolume!=='boolean')
      throw Error('Expected boolean allocateByVolume for '+group.name);
    if (typeof group.name!=='string' || !group.name.trim() || !Array.isArray(group.members) || group.members.length<2)
      throw Error('A combined weighing needs a name and at least two members');
    group.members.forEach(known);
    const key=JSON.stringify([...group.members].sort());
    if (seen.has(key)) throw Error('Duplicate combined weighing for '+group.name);
    seen.add(key);
  }
}
function publish(entries,data=masses) {
  validate(data,new Set(Object.keys(entries).filter(id=>!entries[id].editor)));
  const label=m=>m.grams+' g · '+m.status+(m.note?' ('+m.note+')':'');
  for (const [id,m] of Object.entries(data.items)) {
    entries[id].mass=m;
    entries[id].massLabel=label(m);
  }
  for (const group of data.combinations) {
    for (const id of new Set(group.members)) {
      const entry=entries[id];
      entry.massLabel=[entry.massLabel,group.name+' · '+label(group)+' together'].filter(Boolean).join(' / ');
    }
  }
  return data.combinations;
}

function printReport(entries) {
  const {volumes,calibration,allocated}=prints;
  const rows=[['Part ID','Name','Volume (cm³)','Weight (g)','Status','Basis']];
  for (const [id,volume] of Object.entries(volumes)) {
    const {name,mass}=entries[id],group=allocated.get(id);
    const basis=group ? 'Volume share of '+group.name+' ('+group.grams+' g)' :
      mass.status==='measured' && mass.printed===false ? 'Measured hardware · '+(mass.note||'excluded from print calibration') :
      calibration.used.includes(id) ? 'Weighed individually · used for calibration' :
      calibration.excluded.includes(id) ? 'Weighed individually · outside calibration range' :
      input.items[id] ? 'Individual estimate' : 'Volume × '+calibration.densityGPerCm3.toFixed(6)+' g/cm³';
    rows.push([id,name,volume.toFixed(6),mass.grams,mass.status,basis]);
  }
  const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
  return rows.map(row=>row.map(quote).join(',')).join('\n')+'\n';
}
module.exports={masses,prints,validate,publish,printReport};
