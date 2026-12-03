'use strict';
let traceData=null,traceSwitches={},traceCursorRequest=0,traceCompared=new Set();
window.clearTraceView=()=>{traceData=null;traceCursorRequest++;$('traceView').hidden=true;$('tracePlot').textContent='';$('traceLegend').textContent='';};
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
    traceCompared=new Set(options.parts?.slice(1)||[]);drawTraceChoices();
  }
};
const traceControls=simulationControls;
simulationControls=function(){traceControls();for(const id of ['traceDuration','traceSamples','traceInitial','tracePart','traceQuantity','traceCursor','traceExport'])$(id).disabled=simulationBusy;for(const e of $('traceParts').querySelectorAll('input'))e.disabled=simulationBusy;};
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
    const settings=options??{duration:$('traceDuration').valueAsNumber,samples:$('traceSamples').valueAsNumber,initial:$('traceInitial').checked,parts:traceSelectedParts(),switches:{...traceSwitches}};
    simulationAnalysis=PiWireSimulation.analyze(doc);
    if(!simulationAnalysis.ready)throw Error(tr('Calculation blocked: missing model or wiring error.'));
    simulationProject=structuredClone(doc);$('simulationConsole').textContent='';$('simulationStatus').textContent=tr('Calculating time domain…');
    const result=await simulationCall('transient',{circuit:PiWireSimulation.compile(simulationProject),options:settings});
    if(epoch!==simulationEpoch)return;
    simulationRunOwner=owner;simulationResult(result);traceData=result.trace;$('traceNotice').textContent='';
    if(options?.parts?.length){$('tracePart').value=options.parts[0];traceCompared=new Set(options.parts.slice(1));drawTraceChoices();}
    $('traceCursor').max=String(result.trace.time.length-1);$('traceCursor').value=String(result.cursor);
    plotTransient();return result;
  }catch(error){if(epoch===undefined||epoch===simulationEpoch){simulationProject=null;simulationFailed(error);}throw error;}
  finally{simulationBusy=false;simulationControls();render(false);}
}
function traceSelectedParts(){return [...new Set([$('tracePart').value,...traceCompared])].filter(Boolean).slice(0,8);}
function drawTraceChoices(){
  const main=$('tracePart').value;
  $('traceParts').innerHTML=[...$('tracePart').options].filter(o=>o.value!==main).map(o=>`<label class="trace-choice"><input type="checkbox" value="${C.esc(o.value)}" ${traceCompared.has(o.value)?'checked':''}><span>${C.esc(o.textContent)}</span></label>`).join('');
  for(const input of $('traceParts').querySelectorAll('input'))input.onchange=()=>{
    if(input.checked&&traceSelectedParts().length>=8&&!traceCompared.has(input.value)){input.checked=false;toast(tr('Choose at most eight components.'));return;}
    if(input.checked)traceCompared.add(input.value);else traceCompared.delete(input.value);
    traceSelectionChanged();
  };
}
function traceSelectionChanged(){
  rememberTraceSettings();
  if(traceData&&traceSelectedParts().some(id=>!traceData.series.some(s=>s.part===id))){
    simulationStop().then(()=>{$('traceNotice').textContent=tr('Run again to measure the selected components.');}).catch(simulationFailed);
  }else plotTransient();
}
function plotTransient(){
  const primary=traceData?.series.find(s=>s.part===$('tracePart').value);
  $('traceView').hidden=!primary;if(!primary)return;
  const units=PiWireTrace.units;
  const labels={voltage:'Voltage',current:'Current',power:'Power',speed:'Angular speed',rpm:'Rotational speed',angle:'Position',torque:'Torque',count:'Counter value',temperature:'Temperature',lux:'Illuminance',code:'Code'};
  const keys=['voltage','current','power',...Object.keys(primary.states||{}).filter(k=>units[k])];
  const selected=$('traceQuantity').value;
  $('traceQuantity').innerHTML=keys.map(k=>`<option value="${k}">${C.esc(tr(labels[k]))}</option>`).join('');
  $('traceQuantity').value=keys.includes(selected)?selected:'voltage';
  const quantity=$('traceQuantity').value,unit=units[quantity],ids=traceSelectedParts();
  const colors=['#078a78','#bd4a61','#456bc4','#ad6919','#8b51ad','#44822f','#ad486e','#347c87'];
  const curves=traceData.series.filter(s=>ids.includes(s.part)).map(s=>({...s,values:s[quantity]||s.states?.[quantity]})).filter(s=>s.values);
  curves.sort((a,b)=>ids.indexOf(a.part)-ids.indexOf(b.part));
  const values=curves.flatMap(s=>s.values),times=traceData.time;
  let low=Math.min(...values),high=Math.max(...values);if(high-low<Math.max(1e-12,Math.abs(high)*1e-9)){low-=Math.max(1,Math.abs(high)*.1);high+=Math.max(1,Math.abs(high)*.1);}
  const x=t=>58+(t-times[0])/(times.at(-1)-times[0])*540,y=v=>174-(v-low)/(high-low)*150;
  const cursor=Number($('traceCursor').value),t=times[cursor];
  $('tracePlot').innerHTML=`<svg role="img" aria-label="${C.esc(tr(labels[quantity])+' · '+unit)}" viewBox="0 0 640 215"><path d="M58 24V174H598" class="trace-axis"/>${curves.map((s,k)=>`<path d="${s.values.map((v,i)=>(i?'L':'M')+x(times[i]).toFixed(2)+' '+y(v).toFixed(2)).join('')}" class="trace-line" style="stroke:${colors[k]}"/>`).join('')}<path d="M${x(t)} 24V174" class="trace-cursor"/><text x="3" y="30">${high.toPrecision(3)} ${unit}</text><text x="3" y="174">${low.toPrecision(3)} ${unit}</text><text x="58" y="203">${times[0].toPrecision(2)} s</text><text x="598" y="203" text-anchor="end">${times.at(-1).toPrecision(3)} s</text></svg>`;
  $('traceLegend').innerHTML=curves.map((s,k)=>`<div><span class="trace-swatch" style="background:${colors[k]}"></span>${C.esc(s.name)}: ${s.values[cursor].toPrecision(5)} ${unit}</div>`).join('');
  $('traceTime').textContent=`t = ${t.toPrecision(5)} s · ${primary[quantity]?.[cursor]??primary.states?.[quantity]?.[cursor]} ${unit}`;
}
$('traceQuantity').onchange=plotTransient;
$('tracePart').onchange=()=>{traceCompared.delete($('tracePart').value);drawTraceChoices();traceSelectionChanged();};
$('traceCursor').oninput=async()=>{
  if(!traceData)return;plotTransient();const index=Number($('traceCursor').value),epoch=simulationEpoch,request=++traceCursorRequest;
  try{const result=await simulationCall('trace_point',{index});if(epoch===simulationEpoch&&request===traceCursorRequest)simulationResult(result);}
  catch(error){if(epoch===simulationEpoch&&request===traceCursorRequest)simulationFailed(error);}
};
$('tracePlot').onclick=event=>{
  const svg=$('tracePlot').querySelector('svg');if(!svg||!traceData||simulationBusy)return;
  const r=svg.getBoundingClientRect(),fraction=Math.min(1,Math.max(0,((event.clientX-r.left)/r.width*640-58)/540));
  const time=traceData.time[0]+fraction*(traceData.time.at(-1)-traceData.time[0]);
  $('traceCursor').value=String(traceData.time.reduce((best,t,i)=>Math.abs(t-time)<Math.abs(traceData.time[best]-time)?i:best,0));$('traceCursor').oninput();
};
$('tracePlot').onkeydown=event=>{
  if(!traceData||simulationBusy||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();const n=traceData.time.length-1;
  $('traceCursor').value=String(event.key==='Home'?0:event.key==='End'?n:Math.min(n,Math.max(0,Number($('traceCursor').value)+(event.key==='ArrowRight'?1:-1))));$('traceCursor').oninput();
};
$('traceExport').onclick=async()=>{
  if(!traceData||simulationBusy)return;
  try{await native('saveTraceCSV',{name:doc.title+'-measurements',text:PiWireTrace.csv(traceData)});}catch(error){toast(error.message);}
};

function rememberTraceSettings(){
  if(!doc.simulation||!$('traceDuration').checkValidity()||!$('traceSamples').checkValidity())return;
  const options={duration:$('traceDuration').valueAsNumber,samples:$('traceSamples').valueAsNumber,initial:$('traceInitial').checked,parts:traceSelectedParts(),switches:{...traceSwitches}};
  if(!Number.isFinite(options.duration)||!Number.isInteger(options.samples)||!options.parts[0])return;
  doc.simulation={...doc.simulation,traceOptions:options};changed();
}
for(const id of ['traceDuration','traceSamples','traceInitial'])$(id).onchange=()=>{rememberTraceSettings();simulationStop().catch(simulationFailed);};
