'use strict';

// One linear track. The wiper moves from terminal 1 (CCW) to 3 (CW).
// The illustrative travel angle is independent of the electrical ratio.
// Also serialized into the local worker for live adjustment.
function DeckTrackSplit({resistanceOhm:ohms,wiperPercent:position}) {
  if (!(Number.isFinite(ohms) && ohms>0 && Number.isFinite(position) && position>=0 && position<=100))
    throw Error('Set a positive track resistance and a wiper position from 0 to 100%.');
  return [ohms*(position/100),ohms*((100-position)/100)];
}
const DeckPotentiometer=(()=>{
  const pins=Object.freeze({'1':Object.freeze([20,86]),'2':Object.freeze([40,86]),'3':Object.freeze([60,86])});
  const sweep=270,angle=percent=>percent*sweep/100-sweep/2;
  // The face is translated and scaled inside the 80 × 96 footprint.
  // Use the same travel and stops for generated art and live operation.
  const dial=Object.freeze({cx:40,cy:37,r:21,angle,
    turn({x,y},last) {
      const dx=x-this.cx,dy=this.cy-y;
      if (Math.hypot(dx,dy)<3) return last;
      const degrees=Math.atan2(dx,dy)*180/Math.PI;
      // Keep the nearer stop when dragging through the bottom gap.
      if (Math.abs(degrees)>angle(100)) {
        if (last<=25) return 0;
        if (last>=75) return 100;
        return degrees<0?0:100;
      }
      return Math.round((degrees-angle(0))*100/sweep);
    }
  });
  const stops=Array.from({length:11},(_,i)=>
    '<path transform="rotate('+angle(i*10)+' 40 40)" d="M40 5v'+(i%5?3:5)+'" stroke="#f8fafc" stroke-width="1.6"/>').join('');
  const pads=Object.entries(pins).map(([id,[x,y]])=>
    '<circle cx="'+x+'" cy="'+y+'" r="5.6" fill="#e7bb67"/>'+
    '<text x="'+x+'" y="78" fill="white" text-anchor="middle" font-size="8" font-weight="bold">'+id+'</text>').join('');
  const split=DeckTrackSplit;
  function generate(values) {
    const {resistanceOhm:ohms,wiperPercent:position}=values;
    const [low,high]=split(values);
    const format=v=>Number(v.toPrecision(6))+' Ω';
    const note='1–2  '+format(low)+'   ·   2–3  '+format(high);
    const description=ohms+' Ω linear potentiometer · wiper '+position+'% · '+note;
    const svg='<g stroke="none">'+
      '<rect x=".6" y=".6" width="78.8" height="94.8" rx="5" fill="#126ca8" stroke="#154569" stroke-width="1.2"/>'+
      '<g transform="translate(4 1) scale(.9)">'+
      '<circle cx="40" cy="40" r="37" fill="#354455" stroke="#bdd0d9" stroke-width="2"/>'+stops+
      '<circle cx="40" cy="40" r="28" fill="#202c39" stroke="#15202a" stroke-width="2"/>'+
      '<circle cx="40" cy="40" r="26" fill="none" stroke="#566877" stroke-width="4" stroke-dasharray="2 2.084"/>'+
      '<rect data-wiper="'+position+'" transform="rotate('+angle(position)+' 40 40)" x="37.5" y="17" width="5" height="21" rx="1.5" fill="#ffcf24"/>'+
      '<circle cx="40" cy="40" r="3" fill="#ffcf24"/></g>'+pads+'</g>';
    return {electrical:values,visual:{svg,description,note,viewBox:'0 0 80 96'}};
  }
  return Object.freeze({pins,dial,split,generate});
})();
if (typeof module!=='undefined') module.exports=DeckPotentiometer;
