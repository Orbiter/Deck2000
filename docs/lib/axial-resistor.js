'use strict';

// Vishay 20143 and 49411. Only the conventional two/three significant
// digit codes and multipliers from silver through white are represented.
// https://www.vishay.com/docs/20143/colorcod.pdf
// https://www.vishay.com/docs/49411/resistor_color_code_calculator.pdf
const DeckAxialResistor=(()=>{
  const names=['Black','Brown','Red','Orange','Yellow','Green','Blue','Violet','Grey','White','Gold','Silver'];
  const colors=['#171820','#814024','#d82427','#f47816','#ffdb1c','#008849','#175bc6','#843ca5',
    '#85858a','#fffefa','#c5972c','#c7cdd3'];
  const tolerances=new Map([[1,1],[2,2],[.5,5],[.25,6],[.1,7],[.05,8],[5,10],[10,11]]);
  function band(index,role,value) {
    return {name:names[index],color:colors[index],role,value};
  }

  function encode(ohms,tolerance) {
    if (ohms===undefined) return {bands:[],note:'Choose a resistance to see the bands.'};
    // Start with the shortest round-tripping decimal. Do not silently
    // round a custom value or substitute the closest preferred value.
    const [mantissa,exponent]=ohms.toExponential().split('e');
    const significant=mantissa.replace('.','');
    const precision=tolerance<=1 || significant.length===3;
    for (const n of precision?[3,2]:[2,3]) {
      const power=Number(exponent)-n+1;
      if (significant.length>n || power< -2 || power>9 || n===3 && tolerance===20) continue;
      const digits=significant.padEnd(n,'0');
      const bands=[...digits].map((digit,i)=>band(+digit,'Digit '+(i+1),digit));
      bands.push(band(power===-2?11:power===-1?10:power,'Multiplier','×'+Number('1e'+power)));
      if (tolerance===20) return {bands,note:'No tolerance band means ±20%.'};
      if (!tolerances.has(tolerance)) return {bands,unknown:true,note:tolerance===undefined?
        'Tolerance unset. The dashed band is a placeholder.':
        'No supported tolerance color for ±'+tolerance+'%. The dashed band is a placeholder.'};
      bands.push(band(tolerances.get(tolerance),'Tolerance','±'+tolerance+'%'));
      return {bands,note:''};
    }
    return {bands:[],note:'No exact band code in the supported range. The entered value is preserved.'};
  }

  // A single, pin-aligned drawing for the footprint, the inspector and the
  // live preview. SVG markup contains only fixed shapes and palette data.
  // Power rating does not determine the dimensions of an unknown package.
  const pins=Object.freeze({'1':Object.freeze([10,9]),'2':Object.freeze([90,9])});
  function artwork({bands,unknown}) {
    const positions=bands.filter(b=>b.role.startsWith('Digit')).length===3?[27,36,44,52]:[27,39,51];
    const stripes=bands.map(({role,color,name},i)=>{
      const x=role==='Tolerance'?67:positions[i];
      const y=x===27 || x===67?1:2.5;
      const metal=name==='Silver'||name==='Gold';
      return '<rect data-band="'+name+'" x="'+x+'" y="'+y+'" width="6" height="'+(18-2*y)+
        '" rx=".45" fill="'+color+'" stroke="#15191e" stroke-opacity=".4" stroke-width=".28"/>'+
        (metal?'<path d="M'+(x+.5)+' 7l5-3v2l-5 3Z" fill="#fff" opacity=".65"/>':'');
    }).join('');
    const placeholder=unknown?
      '<rect x="66.7" y="1.6" width="6.6" height="14.8" rx="1" fill="#fff4dd" stroke="#654529" stroke-width=".6" stroke-dasharray="1.5 1"/>'+
      '<path d="M68.4 7a1.6 1.6 0 1 1 2.4 1.4q-.8.5-.8 1.7M70 12v.25" fill="none" stroke="#614129" stroke-width="1.1" stroke-linecap="round"/>':'';
    return '<g stroke="none">'+
      '<path d="M10 9H90" stroke="#56616b" stroke-width="4"/><path d="M10 8.6H90" stroke="#bdc7cf" stroke-width="2.8"/>'+
      '<path d="M10 8H90" stroke="#f8fcff" stroke-width=".95"/>'+
      '<path d="M26 .6H33C36 .6 36 2.5 40 2.5H60C64 2.5 64 .6 67 .6H74Q79 .6 79 9T74 17.4H67C64 17.4 64 15.5 60 15.5H40C36 15.5 36 17.4 33 17.4H26Q21 17.4 21 9T26 .6Z" fill="#edd09b" stroke="#806043" stroke-width=".8"/>'+
      stripes+placeholder+
      '<path d="M21.5 9Q22 13 26 13H33L40 12H60L67 13H74Q78 13 78.5 9Q78.5 17 74 17H67L60 15H40L33 17H26Q21.5 17 21.5 9Z" fill="#361907" opacity=".26"/>'+
      '<path d="M24 5Q25 3.5 27 3.5H33L40 5.3H60L67 3.5H74Q75 3.5 76 5" stroke="#fff" opacity=".34" fill="none" stroke-width="1.45" stroke-linecap="round"/>'+
      '</g>';
  }
  function generate(values) {
    const {resistanceOhm:ohms,tolerancePercent:tolerance,powerW:watts}=values;
    const code=encode(ohms,tolerance);
    const description=[ohms===undefined?'Resistance unset':ohms+' Ω',
      tolerance===undefined?'Tolerance unset':'±'+tolerance+'%',
      watts===undefined?'Power rating unset':watts+' W',
      code.bands.map(b=>b.name).join(' · '),code.note].filter(Boolean).join(' · ');
    const label=ohms===undefined?'R':ohms+'Ω';
    const caption=code.bands.length?'':label.length<=8?label:'R';
    return {electrical:values,visual:{...code,description,caption,viewBox:'0 0 100 18',svg:artwork(code)}};
  }
  return Object.freeze({generate,pins});
})();
if (typeof module!=='undefined') module.exports=DeckAxialResistor;
