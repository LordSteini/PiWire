/* Derive a readable accent palette; LED/wire colours keep their own meaning. */
(function(root){
'use strict';
const rgb=h=>h.slice(1).match(/../g).map(s=>parseInt(s,16));
const hex=a=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>hex(rgb(a).map((v,i)=>v*(1-t)+rgb(b)[i]*t));
function luminance(h){return rgb(h).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function palette(color,dark){
  if(!/^#[0-9a-f]{6}$/i.test(color))throw Error('Invalid accent colour');
  const surface=dark?'#1d2b2f':'#ffffff',canvas=dark?'#192427':'#f7faf9';let accent=color;
  const target=dark?'#ffffff':'#000000';
  for(let i=0;i<=100;i++){accent=mix(color,target,i/100);if(contrast(accent,surface)>=4.5&&contrast(accent,canvas)>=4.5)break;}
  const ink=contrast(accent,'#ffffff')>=contrast(accent,'#000000')?'#ffffff':'#000000';
  return {'--accent':accent,'--action':accent,'--on-accent':ink,'--action-hover':mix(accent,ink==='#ffffff'?'#000000':'#ffffff',.12),
    '--subtle-accent':accent,'--focus-ring':accent+'40','--tinted':mix(surface,accent,.12),'--tinted-line':mix(surface,accent,.4),
    '--diagram-accent':accent,'--diagram-selected':mix(canvas,accent,.14),'--pin-hover':mix(canvas,accent,.45)};
}
function apply(root,color,dark){const names=Object.keys(palette('#087f70',dark));for(const name of names)root.style.removeProperty(name);if(color)for(const [k,v] of Object.entries(palette(color,dark)))root.style.setProperty(k,v);}
const api={palette,apply,contrast};if(typeof module!=='undefined')module.exports=api;root.PiWireTheme=api;
})(typeof window==='undefined'?globalThis:window);
