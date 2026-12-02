'use strict';
let traceData=null,traceSwitches={},traceCursorRequest=0;
window.clearTraceView=()=>{traceData=null;traceCursorRequest++;$('traceView').hidden=true;$('tracePlot').textContent='';};
const traceLayout=simulationLayout;
simulationLayout=function(){
  traceLayout();const enabled=$('simulationExecution').value==='transient';
  $('transientControls').hidden=!enabled;$('dcModelNote').hidden=enabled;
  $('protocolScopeNote').hidden=!doc.parts.some(p=>C.simulationInfo(p).status==='protocol');
  $('logicScopeNote').hidden=!doc.parts.some(p=>C.template(p.kind)?.category==='logic');
  if(enabled)$('simulationGPIODetails').hidden=true;
  const parts=doc.parts.filter(p=>!['none','pi','ground','junction','connector'].includes(C.simulationInfo(p).model));
  const key=parts.map(p=>p.id).join(',');
  if($('tracePart').dataset.parts!==key){
    $('tracePart').innerHTML=parts.map(p=>`<option value="${C.esc(p.id)}">${C.esc(p.name)}</option>`).join('');
    $('tracePart').dataset.parts=key;
    const options=doc.simulation?.traceOptions??{};$('traceDuration').value=options.duration??.05;$('traceSamples').value=options.samples??501;$('traceInitial').checked=options.initial??true;traceSwitches={...options.switches};
    const preferred=parts.find(p=>['capacitor','elco','variableCapacitor','inductor','motor','counter'].includes(p.kind));
    if(preferred)$('tracePart').value=preferred.id;
    if(options.parts?.[0]&&parts.some(p=>p.id===options.parts[0]))$('tracePart').value=options.parts[0];
  }
};
const traceControls=simulationControls;
simulationControls=function(){traceControls();for(const id of ['traceDuration','traceSamples','traceInitial','tracePart','traceQuantity','traceCursor'])$(id).disabled=simulationBusy;};
const traceStop=simulationStop;
simulationStop=async function(...args){window.clearTraceView();return traceStop(...args);};
const traceExit=window.exitSimulationForProject;
window.exitSimulationForProject=()=>{window.clearTraceView();traceSwitches={};$('tracePart').dataset.parts='';traceExit();};
const traceExecutionChange=$('simulationExecution').onchange;
$('simulationExecution').onchange=async()=>{
  traceExecutionChange();try{await simulationStop();simulationLayout();render(false);}catch(error){simulationFailed(error);}
};
window.setTransientContact=(id,closed)=>{
  if($('simulationExecution').value!=='transient')return false;
  if(simulationBusy)throw Error('The simulation is busy');
  traceSwitches[id]=closed;rememberTraceSettings();window.clearTraceView();
  simulationResult({state:'idle',active:false,measurements:[],gpio:[],warnings:[],switches:{...traceSwitches}});
  return true;
};
async function startTransient(options,owner=null){
  if(simulationBusy)throw Error('The simulation is busy');
  simulationBusy=true;simulationControls();let epoch;
  try{
    await simulationStop();epoch=simulationEpoch;
    for(const id of ['traceDuration','traceSamples'])if(!$(id).checkValidity())throw Error(tr('Invalid time-domain settings.'));
    const settings=options??{duration:$('traceDuration').valueAsNumber,samples:$('traceSamples').valueAsNumber,initial:$('traceInitial').checked,parts:[$('tracePart').value],switches:{...traceSwitches}};
    simulationAnalysis=PiWireSimulation.analyze(doc);
    if(!simulationAnalysis.ready)throw Error(tr('Calculation blocked: missing model or wiring error.'));
    simulationProject=structuredClone(doc);$('simulationConsole').textContent='';$('simulationStatus').textContent=tr('Calculating time domain…');
    const result=await simulationCall('transient',{circuit:PiWireSimulation.compile(simulationProject),options:settings});
    if(epoch!==simulationEpoch)return;
    simulationRunOwner=owner;simulationResult(result);traceData=result.trace;
    $('traceCursor').max=String(result.trace.time.length-1);$('traceCursor').value=String(result.cursor);
    plotTransient();return result;
  }catch(error){if(epoch===undefined||epoch===simulationEpoch){simulationProject=null;simulationFailed(error);}throw error;}
  finally{simulationBusy=false;simulationControls();render(false);}
}
function plotTransient(){
  const series=traceData?.series.find(s=>s.part===$('tracePart').value);
  $('traceView').hidden=!series;if(!series)return;
  const units={voltage:'V',current:'A',power:'W',speed:'rad/s',rpm:'rpm',angle:'°',torque:'Nm',count:'counts',temperature:'°C',lux:'lx',code:'code'};
  const labels={voltage:'Voltage',current:'Current',power:'Power',speed:'Angular speed',rpm:'Rotational speed',angle:'Position',torque:'Torque',count:'Counter value',temperature:'Temperature',lux:'Illuminance',code:'Code'};
  const keys=['voltage','current','power',...Object.keys(series.states||{}).filter(k=>units[k])];
  const selected=$('traceQuantity').value;
  $('traceQuantity').innerHTML=keys.map(k=>`<option value="${k}">${C.esc(tr(labels[k]))}</option>`).join('');
  $('traceQuantity').value=keys.includes(selected)?selected:'voltage';
  const quantity=$('traceQuantity').value,unit=units[quantity];
  const values=series[quantity]||series.states[quantity],times=traceData.time;
  let low=Math.min(...values),high=Math.max(...values);if(high-low<Math.max(1e-12,Math.abs(high)*1e-9)){low-=Math.max(1,Math.abs(high)*.1);high+=Math.max(1,Math.abs(high)*.1);}
  const x=t=>58+(t-times[0])/(times.at(-1)-times[0])*540,y=v=>174-(v-low)/(high-low)*150;
  const path=values.map((v,i)=>(i?'L':'M')+x(times[i]).toFixed(2)+' '+y(v).toFixed(2)).join('');
  const cursor=Number($('traceCursor').value),t=times[cursor],value=values[cursor];
  $('tracePlot').innerHTML=`<svg role="img" aria-label="${C.esc(series.name+' · '+unit)}" viewBox="0 0 640 215"><path d="M58 24V174H598" class="trace-axis"/><path d="${path}" class="trace-line"/><path d="M${x(t)} 24V174" class="trace-cursor"/><text x="3" y="30">${high.toPrecision(3)} ${unit}</text><text x="3" y="174">${low.toPrecision(3)} ${unit}</text><text x="58" y="203">${times[0].toPrecision(2)} s</text><text x="598" y="203" text-anchor="end">${times.at(-1).toPrecision(3)} s</text></svg>`;
  $('traceTime').textContent=`t = ${t.toPrecision(5)} s · ${value.toPrecision(5)} ${unit}`;
}
$('traceQuantity').onchange=plotTransient;$('tracePart').onchange=plotTransient;
$('traceCursor').oninput=async()=>{
  if(!traceData)return;plotTransient();const index=Number($('traceCursor').value),epoch=simulationEpoch,request=++traceCursorRequest;
  try{const result=await simulationCall('trace_point',{index});if(epoch===simulationEpoch&&request===traceCursorRequest)simulationResult(result);}
  catch(error){if(epoch===simulationEpoch&&request===traceCursorRequest)simulationFailed(error);}
};

function rememberTraceSettings(){
  if(!doc.simulation||!$('traceDuration').checkValidity()||!$('traceSamples').checkValidity())return;
  const options={duration:$('traceDuration').valueAsNumber,samples:$('traceSamples').valueAsNumber,initial:$('traceInitial').checked,parts:[$('tracePart').value],switches:{...traceSwitches}};
  if(!Number.isFinite(options.duration)||!Number.isInteger(options.samples)||!options.parts[0])return;
  doc.simulation={...doc.simulation,traceOptions:options};changed();
}
for(const id of ['traceDuration','traceSamples','traceInitial'])$(id).onchange=()=>{rememberTraceSettings();simulationStop().catch(simulationFailed);};
const tracePartChange=$('tracePart').onchange;$('tracePart').onchange=()=>{rememberTraceSettings();tracePartChange();};
