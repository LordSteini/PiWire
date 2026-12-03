/* Shared measured-trace export. No recomputation or interpolated display strings. */
(function(root){
'use strict';
const units={voltage:'V',current:'A',power:'W',speed:'rad/s',rpm:'rpm',angle:'deg',torque:'Nm',count:'count',temperature:'degC',lux:'lx',code:'code'};
function channels(trace){
  if(!trace||!Array.isArray(trace.time)||trace.time.length<2||trace.time.length>2001||!Array.isArray(trace.series)||trace.series.length>8)throw Error('Invalid measured trace');
  if(!trace.time.every(Number.isFinite))throw Error('Invalid trace timestamps');
  const columns=[];
  for(const s of trace.series){
    for(const [key,values] of Object.entries({voltage:s.voltage,current:s.current,power:s.power,...s.states})){
      if(!units[key])continue;
      if(!Array.isArray(values)||values.length!==trace.time.length||!values.every(Number.isFinite))throw Error('Incomplete measured trace');
      columns.push({part:s.part,name:s.name,key,unit:units[key],values});
    }
  }
  return columns;
}
function csv(trace){
  const quote=s=>'"'+String(s).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
  const columns=channels(trace);
  return [ ['time [s]',...columns.map(c=>`${c.name} (${c.part}) · ${c.key} [${c.unit}]`)].map(quote).join(','),
    ...trace.time.map((t,i)=>[t,...columns.map(c=>c.values[i])].join(','))].join('\r\n')+'\r\n';
}
const api={units,channels,csv};if(typeof module!=='undefined')module.exports=api;root.PiWireTrace=api;
})(typeof window==='undefined'?globalThis:window);
