'use strict';

// Parse one format for manual entry, CSV and device logs. Keep raw source
// with a reversible mapping. No guessed units or browser arrival timestamps.
const DeckMeasurements=(()=>{
  const limit=262144;
  const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  const finite=n=>Number.isFinite(n) && Math.abs(n)<=1e12;
  const positive=n=>finite(n) && n>0;
  const label=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n && !/[\x00-\x1f]/.test(s);
  function check(ok,msg) {if (!ok) throw Error(msg);}
  const groups=[
    {s:1000,ms:1,'µs':.001},{V:1,mV:.001},{A:1000,mA:1,'µA':.001},
    // The IMU channel uses standard gravity. No mass conversion belongs here.
    {g:9.80665,'m/s²':1},{m:1000,cm:10,mm:1},{'°':1,rad:180/Math.PI},
    {'°/s':1,'rad/s':180/Math.PI,rpm:6},{C:1e6,mC:1000,'µC':1,nC:.001},{W:1000,mW:1},{mWh:1,Wh:1000,J:1/3.6,mJ:1/3600},
    {'m/s':1000,'mm/s':1,'cm/s':10},{Pa:1,hPa:100,kPa:1000},
    {N:1,mN:.001},{'mN·m':1,'N·m':1000}
  ];
  function units(target) {
    const group=groups.find(g=>Object.hasOwn(g,target));
    return group?[target,...Object.keys(group).filter(u=>u!==target)]:[target];
  }
  function convert(n,input,unit) {
    if (input===unit) return n;
    const g=groups.find(g=>Object.hasOwn(g,unit) && Object.hasOwn(g,input));
    check(g,'Incompatible units for '+unit+'.');
    return n*g[input]/g[unit];
  }

  // Numeric rows, optional unique headers. Quotes are useful for labels
  // containing commas. Multiline records and partial numbers are ambiguous.
  function fields(line,sep,row) {
    const values=[];
    let i=0;
    while (true) {
      let value='';
      if (line[i]==='"') {
        i++;
        for (;;) {
          check(i<line.length,'Missing closing quote on line '+row+'.');
          const c=line[i++];
          if (c!=='"') value+=c;
          else if (line[i]==='"') {value+='"';i++;}
          else break;
        }
        check(i===line.length || line[i]===sep,'Invalid quoted cell on line '+row+'.');
      } else {
        const end=line.indexOf(sep,i);
        value=line.slice(i,end<0?line.length:end);
        check(!value.includes('"'),'Unexpected quote on line '+row+'.');
        i+=value.length;
      }
      values.push(value.trim());
      check(values.length<=32,'Use up to 32 columns.');
      if (i===line.length) return values;
      i++;
    }
  }
  function parse(text) {
    check(typeof text==='string' && text.length<=limit && text.trim(),'Enter up to 256 KiB of readings.');
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    check(lines.length<=501,'Use up to 500 readings plus a header.');
    const first=lines[0].replace(/"(?:[^"]|"")*"/g,'');
    const sep=first.includes('\t')?'\t':first.includes(';')?';':',';
    const names=fields(lines[0],sep,1);
    check(names.length>=2,'Use time and at least one reading, separated by commas, tabs or semicolons.');
    const header=names.every(v=>!number.test(v) && !/^[+-]?(?:NaN|Infinity)$/i.test(v));
    const columns=header?names:names.map((_,i)=>i?'Value '+i:'Time');
    check(columns.every(c=>label(c,100)) && new Set(columns).size===columns.length,'Give each column a unique heading.');
    const rows=[];
    for (let i=header?1:0;i<lines.length;i++) {
      const row=fields(lines[i],sep,i+1);
      check(row.length===columns.length,'Wrong column count on line '+(i+1)+'.');
      rows.push(row.map((v,j)=>{
        if (!v) return null;
        check(number.test(v) && finite(Number(v)),'Invalid number on line '+(i+1)+' in '+columns[j]+'. Use a decimal point.');
        return Number(v);
      }));
    }
    check(rows.length && rows.length<=500,'Use 1–500 rows of readings.');
    return {columns,rows};
  }

  function align(table,clock,end) {
    const {column,unit,zero,shift}=clock;
    check(Number.isInteger(column) && table.columns[column] && units('ms').includes(unit) &&
      finite(zero) && Number.isInteger(shift) && Math.abs(shift)<=60000,'Check the time column, origin and whole-ms offset.');
    const times=table.rows.map((row,i)=>{
      check(row[column]!=null,'Missing time at reading '+(i+1)+'.');
      const ms=convert(row[column]-zero,unit,'ms')+shift;
      check(Math.abs(ms-Math.round(ms))<1e-6,'Reading '+(i+1)+' falls between whole milliseconds. Resample before importing.');
      return Math.round(ms);
    });
    check(DeckObservationTimes(times,end),'Align the readings with program start. Times must increase within 0–'+end+' ms.');
    return times;
  }
  function series(table,times,clock,mapping) {
    check(Array.isArray(mapping) && mapping.length>0 && mapping.length<=8,'Map 1–8 readings.');
    const taken=new Set([clock.column]),metrics=new Set();
    return mapping.map(({column,metric,input,unit,tolerance})=>{
      check(Number.isInteger(column) && table.columns[column] && !taken.has(column) &&
        label(metric,200) && !metrics.has(metric),'Use each data column and simulation channel once.');
      taken.add(column);metrics.add(metric);
      check(label(unit,20) && units(unit).includes(input) && positive(tolerance),'Check the input unit and positive tolerance for each channel.');
      const points=[];
      table.rows.forEach((row,i)=>{
        if (row[column]===null) return;
        const v=convert(row[column],input,unit);
        check(finite(v),'Reading outside the supported range.');
        points.push([times[i],v]);
      });
      check(points.length,'No readings in '+table.columns[column]+'.');
      return points;
    });
  }

  // A capture is one physical run. Its channels become ordinary trials
  // for the existing calibration search, sharing provenance and role.
  function trials(c,record) {
    check(c && label(c.name,46) && ['fit','check'].includes(c.role) && label(c.instrument,96) &&
      label(c.specimen,96) && label(c.source,180) && label(c.feed,160) && positive(c.volts) &&
      typeof c.notes==='string' && c.notes.trim() && c.notes.length<=240 &&
      typeof c.date==='string' && /^\d{4}-\d\d-\d\d$/.test(c.date) && Number.isFinite(Date.parse(c.date)) &&
      new Date(c.date).toISOString().slice(0,10)===c.date && Number.isFinite(c.saved),
      'Enter a run name, date, specimen, instrument, conditions and positive supply voltage.');
    const table=parse(c.text),times=align(table,c.clock,record.run.now);
    const data=series(table,times,c.clock,c.mapping);
    return c.mapping.map(({metric,label,unit,tolerance},i)=>({
      snapshot:record.snapshot,run:record.run,capture:c.name,name:c.name+' · '+(i+1),role:c.role,
      notes:[c.date,c.specimen,c.instrument,c.notes].join(' · '),feed:c.feed,volts:c.volts,saved:c.saved,
      metric,label,unit,tolerance,points:data[i]
    }));
  }
  function verify(book) {
    const captures=book.captures??[],seen=new Set();
    check(Array.isArray(captures) && captures.length<=16,'Invalid measurement archive.');
    for (const c of captures) {
      const group=book.trials.filter(t=>t.capture===c.name);
      check(group.length && !seen.has(c.name) && DeckExperiment.same(trials(c,group[0]),group),
        'Measurement source and calibration trials disagree.');
      seen.add(c.name);
    }
    check(book.trials.every(t=>t.capture===undefined || seen.has(t.capture)),'Missing measurement source.');
  }
  return {limit,parse,align,units,series,trials,verify};
})();
