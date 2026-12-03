'use strict';
let simulationMode=false, simulationBusy=false, simulationTimer=null, simulationState=null, simulationEpoch=0;
let simulationRunningCode=null,simulationVisuals=null,simulationGPIOState=null;
let simulationRunOwner=null, simulationProject=null, simulationAnalysis=null, simulationExecutionTouched=false, simulationRuntimeReady=false;
const simulationMutationActions=new Set(['undo','redo','duplicate','deletePart','deleteWire','rotate','apply','autoRoute','renameProject','renamePart','symbols','toggleParts','toggleInspector']);
const simulationDefaultCode=`from gpiozero import LED, Button
from time import sleep

red = LED(17)
yellow = LED(27)
green = LED(22)
button = Button(23)

def crossing():
    green.off()
    red.on()
    print("Pedestrian button pressed")

def normal():
    red.off()
    green.on()

button.when_pressed = crossing
button.when_released = normal
normal()
print("Ready — press the button in the circuit")
while True:
    sleep(1)
`;
function simulationCall(action,payload={}) { return native('simulation',{action,payload}); }
function simulationControls(){
  for(const id of ['simulationStart','drawingMode','simulateMode','loadSimulationExample','openPython','savePython','loadCircuitExample','simulationCircuitExample'])$(id).disabled=simulationBusy;
  $('simulationStart').disabled=simulationBusy||!simulationRuntimeReady||simulationAnalysis?.ready===false;
  $('simulationStop').disabled=simulationBusy||(!simulationState?.active&&simulationState?.time===undefined);
  $('simulationExecution').disabled=simulationBusy||!!simulationState?.active;
}
function simulationLayout() {
  const dc=$('simulationExecution').value!=='python';
  $('simulationPythonControls').hidden=dc;
  $('simulationGPIODetails').hidden=!simulationAnalysis?.hasPi;
  $('simulationMeasurementsDetails').open=dc;
}
function simulationIssueText(issue) {
  const part=doc.parts.find(p=>p.id===issue.part),name=part?.name||'';
  const messages={unsupported:()=>tr('Not simulated: {0}. Start is blocked.',name),
    'shorted-source':()=>tr('{0}: source terminals are shorted together.',name),
    unconnected:()=>tr('{0}: unconnected terminals {1}.',name,(issue.pins||[]).join(', ')),
    'automatic-reference':()=>issue.part?tr('Voltage reference: negative terminal of {0}.',name):tr('An isolated circuit uses its own voltage reference.'),
    'no-source':()=>tr('No voltage source is present. Readings will be zero.'),
    'voltage-overload':()=>tr('{0}: rated voltage exceeded.',name),
    'reverse-polarity':()=>tr('{0}: reversed electrolytic capacitor.',name),
    'fuse-overload':()=>tr('{0}: fuse rated current exceeded; use time domain for thermal tripping.',name),
    'fuse-blown':()=>tr('{0}: fuse has tripped.',name),
    'logic-conflict':()=>tr('{0}: S and R are both high; reset dominates.',name),
    'lamp-overload':()=>tr('{0}: lamp rated power exceeded.',name),
    'gpio-overload':()=>tr('GPIO {0}: Stromgrenze überschritten.',issue.gpio),
    overload:()=>tr('Überlastung: {0}',name)};
  return messages[issue.code]?.()||issue.message||issue.code;
}
function simulationFailed(error,log=true) {
  clearTimeout(simulationTimer);simulationTimer=null;
  const message=(error.message||String(error)).replace(/^Error invoking remote method '[^']+': Error: /,'');
  simulationResult({state:'error',active:false,gpio:[],measurements:[],warnings:[],switches:{},failure:{kind:'circuit',message},console:log?message+'\n':''});
}
$('simulationExecution').onchange=()=>{simulationExecutionTouched=true;doc.simulation={...doc.simulation,version:1,code:$('simulationCode').value,analysis:$('simulationExecution').value};simulationLayout();changed();};
function loadCircuitExample(example){return projectAction(async()=>{
  if(!await mayDiscard())return;
  await simulationStop();await native('reset');
  showProject(example());await simulationSetMode(true);
});}
const circuitExamples={lamp:C.lampExample,transistor:C.transistorExample,rc:C.rcExample,motor:C.motorExample,logic:C.counterExample,bus:C.busExample,adc:C.adcExample};
$('loadCircuitExample').onclick=()=>loadCircuitExample(circuitExamples[$('simulationCircuitExample').value]);

function simulationLog(text) {
  if(!text)return;
  const console=$('simulationConsole');
  console.textContent=(console.textContent+text).slice(-32000);
  console.scrollTop=console.scrollHeight;
}
let simulationReadingPart = null;
function simulationReadingsMode() {
  const mode = preferences?.simulationReadings;
  return ['none', 'selected', 'all'].includes(mode) ? mode : preferences?.showSimulationReadings === false ? 'none' : 'all';
}

window.simulationSelection = () => simulationMode && simulationReadingsMode() === 'selected' ? simulationReadingPart : null;

function selectSimulationReading(part) {
  const id = part?.id ?? null;
  if (simulationReadingPart === id) return;
  simulationReadingPart = id;
  if (simulationReadingsMode() === 'selected') render(false);
}

function simulationPaint() {
  if(!simulationMode)return;
  const state=simulationState??{};
  const readings=simulationReadingsMode();
  const measurements=new Map((state.measurements||[]).map(m=>[m.id,m]));
  const warnings=new Set((state.warnings||[]).filter(w=>['overload','lamp-overload','gpio-overload','voltage-overload','reverse-polarity','fuse-overload','fuse-blown','logic-conflict'].includes(w.code)).map(w=>w.part));
  const compiled=simulationTopology;
  if(!compiled)return;
  for(const part of doc.parts) {
    const group=[...$('scene').querySelectorAll('[data-part]')].find(node=>node.dataset.part===part.id);
    if(!group)continue;
    const model=compiled.parts.find(p=>p.id===part.id)?.model;
    group.classList.toggle('simulation-unsupported',model==='none');
    group.classList.toggle('simulation-warning',warnings.has(part.id)||(part.kind==='pi'&&(state.warnings||[]).some(w=>w.code==='gpio-overload')));
    const measurement=measurements.get(part.id);
    if(model==='lamp') {
      const brightness=measurement?.brightness||0;
      group.dataset.brightness=String(brightness);
      group.style.filter=brightness>.01?`drop-shadow(0 0 ${4+brightness*10}px #e9b33a)`:'';
      const bulb=group.querySelector('circle[r="22"]');
      if(bulb){bulb.setAttribute('fill','#f4bd38');bulb.setAttribute('fill-opacity',String(brightness*.85));}
    }
    if(model==='led') {
      const brightness=Math.min(1,Math.max(0,(measurement?.current||0)/.008));
      group.style.filter=brightness>.01?`drop-shadow(0 0 ${3+brightness*7}px ${part.color||'#bd2c43'})`:'';
      const triangle=group.querySelector('path[fill="currentColor"]');
      if(triangle)triangle.setAttribute('fill-opacity',String(.05+brightness*.9));
    }
    if(['switch','button','closedSwitch','changeover','closedButton','dpst','dpdt','relayContact','relayNC','relayChangeover'].includes(model)) {
      group.classList.add('simulation-switch');
      const contactReady=!!(state.active&&state.nodes)||$('simulationExecution').value==='transient'&&!simulationBusy;
      group.setAttribute('role','button');group.setAttribute('tabindex',contactReady?'0':'-1');group.setAttribute('aria-disabled',String(!contactReady));
      group.setAttribute('aria-label',part.name);group.setAttribute('aria-pressed',String(!!state.switches?.[part.id]));
      const actuated=!!(state.switches?.[part.id]??($('simulationExecution').value==='transient'?traceSwitches[part.id]:false));
      if(actuated)group.classList.add('simulation-closed');
      const symbol=group.querySelector('.part-symbol');if(symbol)symbol.innerHTML=C.contactBody(part.kind,actuated);
    }
    const showReading=readings==='all'||readings==='selected'&&part.id===simulationReadingPart;
    if(measurement?.device){
      const info=document.createElementNS('http://www.w3.org/2000/svg','g');info.setAttribute('class','simulation-device-state');info.innerHTML=C.deviceMarkup(part,measurement,showReading);group.append(info);
    }
    if(measurement&&part.kind!=='junction'&&showReading) {
      const text=document.createElementNS('http://www.w3.org/2000/svg','text');
      const box=C.rect(part);text.setAttribute('x','0');text.setAttribute('y',String(Math.max(68,box.y+box.h-part.y+20)));text.setAttribute('text-anchor','middle');
      text.setAttribute('class','simulation-reading');
      text.textContent=`${measurement.voltage.toFixed(2)} V · ${(measurement.current*1000).toFixed(2)} mA`;
      if(measurement.terminals?.length>2)text.textContent+=` (${measurement.voltageTerminals.join('–')} / I${measurement.currentTerminal})`;
      group.append(text);
    }
  }
}
function simulationResult(result) {
  if(result.time===undefined)window.clearTraceView?.();
  const newError=result.state==='error'&&(simulationState?.state!=='error'||simulationState?.errorLine!==result.errorLine);
  const visual=JSON.stringify([result.measurements,result.nodes,result.switches,result.warnings]);
  const repaint=visual!==simulationVisuals;
  simulationVisuals=visual;
  simulationState=result;
  simulationLog(result.console);
  const labels={running:'Läuft',completed:'Beendet',idle:'Bereit',error:'Fehler'};
  $('simulationStatus').dataset.state=simulationAnalysis?.ready===false?'blocked':result.state;
  $('simulationStatus').textContent=tr(simulationAnalysis?.ready===false&&result.state==='idle'?'Calculation blocked':labels[result.state]||'Bereit');
  const warnings=[...(simulationAnalysis?.issues||[]),...(result.warnings||[])];
  const unique=[...new Map(warnings.map(w=>[JSON.stringify(w),w])).values()];
  $('simulationWarnings').textContent=unique.filter(w=>w.code!=='automatic-reference').map(simulationIssueText).join('\n');
  $('simulationReference').textContent=unique.filter(w=>w.code==='automatic-reference').map(simulationIssueText).join(' ');
  $('simulationCoverage').dataset.blocked=String(simulationAnalysis?.ready===false);
  if(simulationAnalysis)$('simulationCoverage').textContent=tr('{0} of {1} components have a model.',simulationAnalysis.supported,simulationAnalysis.total)+(simulationAnalysis.ready?'':' '+tr('Calculation blocked: missing model or wiring error.'));
  const rows=(result.measurements||[]).map(m=>{
    const part=doc.parts.find(p=>p.id===m.id);
    const name=C.esc(part?.name||'');
    const terminals=m.terminals?.length>2?`<details class="terminal-readings"><summary>${name}</summary><small>${C.esc(m.voltageTerminals.join('–'))} · I(${C.esc(m.currentTerminal)})</small>${m.terminals.map(t=>`<div>${C.esc(t.label)}: ${t.voltage.toFixed(3)} V · ${(t.current*1000).toFixed(4)} mA</div>`).join('')}</details>`:name;
    return `<tr><td>${terminals}</td><td>${m.voltage.toFixed(2)}</td><td>${(m.current*1000).toFixed(2)}</td><td>${(m.power*1000).toFixed(2)}</td></tr>`;
  });
  if(repaint)$('simulationMeasurements').innerHTML=rows.join('');
  const gpio=JSON.stringify(result.gpio||[]);
  if(gpio!==simulationGPIOState){
    simulationGPIOState=gpio;
    $('simulationGPIO').innerHTML=(result.gpio||[]).map(pin=>`<tr><td>${pin.bcm}</td><td>${pin.physical}</td><td>${C.esc(tr(pin.mode==='out'?'Ausgang':'Eingang'))}</td><td>${pin.voltage.toFixed(2)}</td><td><span class="gpio-level ${pin.high?'high':'low'}">${pin.high?'HIGH':'LOW'}</span></td></tr>`).join('');
  }
  simulationControls();
  const errorLine=Number.isInteger(result.errorLine)?result.errorLine:null;
  $('simulationError').hidden=result.state!=='error';
  $('simulationError').textContent=result.failure?tr('Circuit calculation failed: {0}',result.failure.message):errorLine?tr('Programmfehler in Zeile {0}. Details stehen in der Konsole.',errorLine):tr('Programmfehler. Details stehen in der Konsole.');
  if(newError&&errorLine&&simulationRunningCode===$('simulationCode').value){
    const text=$('simulationCode'),lines=text.value.split('\n');
    const offset=lines.slice(0,errorLine-1).reduce((n,line)=>n+line.length+1,0);
    text.focus();text.setSelectionRange(offset,offset+(lines[errorLine-1]?.length||0));
  }
  simulationEditorStatus();
  if(repaint)render(false);
}
async function simulationStop(action='stop') {
  clearTimeout(simulationTimer);simulationTimer=null;simulationEpoch++;heldSimulationButton=null;
  const epoch=simulationEpoch;
  if(simulationState)simulationState.active=false;simulationControls();
  const result=await simulationCall(action);
  if(simulationMode&&epoch===simulationEpoch)simulationResult(result);
  simulationRunOwner=null;
  return result;
}
function simulationSchedule(epoch) {
  if(!simulationMode||epoch!==simulationEpoch)return;
  simulationTimer=setTimeout(async()=>{
    try {
      const result=await simulationCall('poll');
      if(epoch!==simulationEpoch)return;
      simulationResult(result);if(result.active)simulationSchedule(epoch);
    } catch(error){if(epoch===simulationEpoch)simulationFailed(error);}
  },100);
}
async function simulationSetMode(enabled) {
  if(simulationBusy||enabled===simulationMode)return;
  simulationBusy=true;simulationControls();
  try {
    if(tourPreview)finishTour();
    if(!enabled){try{await simulationStop();}catch(error){simulationLog(error.message+'\n');}}
    simulationMode=enabled;simulationReadingPart=null;cancelWire();selected=null;
    document.body.classList.toggle('simulation-mode',enabled);
    $('simulationPane').hidden=!enabled;
    $('drawingMode').setAttribute('aria-pressed',String(!enabled));
    $('simulateMode').setAttribute('aria-pressed',String(enabled));
    for(const id of simulationMutationActions)$(id).disabled=enabled;
    if(!enabled)changed();
    if(enabled) {
      simulationRuntimeReady=false;
      $('simulationCode').value=doc.simulation?.code??'';
      simulationRunningCode=null;simulationExecutionTouched=false;
      $('simulationExecution').value=doc.simulation?.analysis??($('simulationCode').value.trim()?'python':'dc');
      simulationEditorStatus();
      try{simulationAnalysis=PiWireSimulation.analyze(doc);simulationTopology=simulationAnalysis.circuit;simulationLayout();}catch(error){simulationTopology=null;simulationAnalysis={ready:false,issues:[{code:'invalid-topology',message:error.message,severity:'error'}],total:doc.parts.length,supported:doc.parts.filter(p=>C.simulationInfo(p).model!=='none').length,hasPi:doc.parts.some(p=>p.kind==='pi')};simulationFailed(error);throw error;}
      simulationState={measurements:[],switches:{},warnings:[],state:'idle',active:false};
      simulationResult(simulationState);
      $('simulationStatus').textContent=tr('Laufzeit wird geladen …');
      try {
        const status=await simulationCall('status');simulationRuntimeReady=!!status.ngspice;
        $('simulationStatus').textContent=!simulationAnalysis.ready?tr('Calculation blocked'):status.ngspice?tr('Bereit'):tr('ngspice fehlt');
        if(!status.ngspice)simulationLog(tr('Das App-Paket ist unvollständig: Die mitgelieferte Simulationslaufzeit fehlt.')+'\n');
        if(!status.gpiozero)simulationLog(tr('gpiozero ist nicht installiert. RPi.GPIO ist verfügbar.')+'\n');
      } catch(error){simulationRuntimeReady=false;simulationFailed(error);$('simulationStatus').textContent=tr('Laufzeit fehlt');}
    }
    setView();render(false);inspect();
  } finally{simulationBusy=false;simulationControls();}
}
$('drawingMode').onclick=()=>simulationSetMode(false).catch(e=>toast(e.message));
$('simulateMode').onclick=()=>simulationSetMode(true).catch(e=>toast(e.message));
async function startSimulation({code=$('simulationCode').value, dc, workspace, owner=null}={}) {
  if(simulationBusy)throw Error('The simulation is busy');
  simulationBusy=true;simulationControls();
  try {
    await simulationStop();
    $('simulationConsole').textContent='';
    const epoch=simulationEpoch;
    const pureCircuit=dc===undefined?$('simulationExecution').value==='dc':dc;
    $('simulationExecution').value=pureCircuit?'dc':'python';simulationLayout();
    simulationAnalysis=PiWireSimulation.analyze(doc);
    if(!simulationAnalysis.ready)throw Error(tr('Calculation blocked: missing model or wiring error.'));
    simulationRunningCode=pureCircuit?'':code;
    simulationProject=structuredClone(doc);
    $('simulationStatus').textContent=tr('Startet …');
    const result=await simulationCall('start',{circuit:PiWireSimulation.compile(simulationProject),code:pureCircuit?'':code,dc:pureCircuit,workspace});
    if(epoch!==simulationEpoch)return;
    simulationRunOwner=owner;
    simulationResult(result);simulationSchedule(epoch);
    return result;
  }catch(error){simulationProject=null;simulationFailed(error);throw error;}
  finally{simulationBusy=false;simulationControls();}
}
$('simulationStart').onclick=()=>($('simulationExecution').value==='transient'?startTransient():startSimulation()).catch(()=>{});
$('simulationStop').onclick=()=>simulationStop().catch(e=>simulationFailed(e));
async function resetSimulation() {
  const result=await simulationStop('reset');
  simulationState=null;simulationProject=null;simulationVisuals=null;simulationGPIOState=null;
  $('simulationGPIO').textContent='';$('simulationError').hidden=true;$('simulationConsole').textContent='';
  $('simulationWarnings').textContent='';$('simulationMeasurements').textContent='';simulationResult({state:'idle',active:false,measurements:[],gpio:[],warnings:[],switches:{}});
  return {state:result.state,gpio:[],measurements:[],warnings:[],switches:{},console:'',errorLine:null};
}
$('simulationReset').onclick=()=>resetSimulation().catch(e=>simulationLog(e.message+'\n'));
$('simulationCode').oninput=()=>{if(!simulationExecutionTouched&&$('simulationCode').value.trim()){$('simulationExecution').value='python';simulationLayout();}doc.simulation={...doc.simulation,version:1,code:$('simulationCode').value};$('simulationError').hidden=true;simulationEditorStatus();changed();};
function insertSimulationText(text){
  const editor=$('simulationCode');editor.focus();
  if(!document.execCommand('insertText',false,text)){
    editor.setRangeText(text,editor.selectionStart,editor.selectionEnd,'end');
  }
  if(doc.simulation?.code!==editor.value)editor.dispatchEvent(new Event('input'));
}
$('simulationCode').onkeydown=event=>{
  const editor=event.target;
  if(event.key==='Tab'){
    event.preventDefault();
    if(editor.selectionStart===editor.selectionEnd&&!event.shiftKey){insertSimulationText('    ');return;}
    const start=editor.value.lastIndexOf('\n',editor.selectionStart-1)+1;
    const last=editor.selectionEnd>editor.selectionStart&&editor.value[editor.selectionEnd-1]==='\n'?editor.selectionEnd-1:editor.selectionEnd;
    const next=editor.value.indexOf('\n',last),end=next<0?editor.value.length:next;
    const block=editor.value.slice(start,end);
    const indented=block.split('\n').map(line=>event.shiftKey?line.replace(/^(?: {1,4}|\t)/,''):'    '+line).join('\n');
    editor.setSelectionRange(start,end);insertSimulationText(indented);editor.setSelectionRange(start,start+indented.length);
  }else if(event.key==='Enter'){
    event.preventDefault();const line=editor.value.slice(0,editor.selectionStart).split('\n').at(-1);
    const indent=/^\s*/.exec(line)[0]+(line.trimEnd().endsWith(':')?'    ':'');
    insertSimulationText('\n'+indent);
  }
};
// Capture before editor handlers: simulation never changes topology or routing.
document.addEventListener('click',event=>{
  if(!simulationMode)return;
  const button=event.target.closest('button');
  if(button&&simulationMutationActions.has(button.id)){event.preventDefault();event.stopImmediatePropagation();}
},true);
let heldSimulationButton=null;
async function simulationSwitch(part,closed) {
  if(window.setTransientContact?.(part,closed))return simulationState;
  if(!simulationState?.nodes||!simulationState.active)throw Error('Start the simulation first');
  const epoch=simulationEpoch;
  const result=await simulationCall('switch',{part,closed});
  if(epoch===simulationEpoch)simulationResult(result);
  return result;
}
const switchFromEditor=(part,closed)=>simulationSwitch(part,closed).catch(e=>simulationLog(e.message+'\n'));
$('canvas').addEventListener('pointerdown',event=>{
  if(!simulationMode)return;
  event.stopImmediatePropagation();event.preventDefault();
  const part=doc.parts.find(p=>p.id===event.target.closest('[data-part]')?.dataset.part);
  const model=part?.simulationModel??part?.kind;
  selectSimulationReading(part);
  if(['button','closedButton'].includes(model)){heldSimulationButton=part.id;switchFromEditor(part.id,true);}
  else if(['switch','closedSwitch','changeover','dpst','dpdt','relayContact','relayNC','relayChangeover'].includes(model))switchFromEditor(part.id,!simulationState?.switches?.[part.id]);
},true);
function releaseSimulationButton(){if(heldSimulationButton){const part=heldSimulationButton;heldSimulationButton=null;switchFromEditor(part,false);}}
window.addEventListener('pointerup',releaseSimulationButton,true);
window.addEventListener('pointercancel',releaseSimulationButton,true);
window.addEventListener('blur',releaseSimulationButton);
$('canvas').addEventListener('keydown',event=>{
  if(!simulationMode||![' ','Enter'].includes(event.key))return;
  const id=event.target.closest('[data-part]')?.dataset.part;
  const part=doc.parts.find(p=>p.id===id),model=part?.simulationModel??part?.kind;
  if(!id||!['button','switch','closedSwitch','changeover','closedButton','dpst','dpdt','relayContact','relayNC','relayChangeover'].includes(model))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(event.repeat)return;
  selectSimulationReading(part);
  if(['button','closedButton'].includes(model)){heldSimulationButton=id;switchFromEditor(id,true);}
  else switchFromEditor(id,!simulationState?.switches?.[id]);
},true);
window.addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key))releaseSimulationButton();},true);
// Native menu and keyboard commands must obey the same mode restrictions.
const drawingMenuAction=window.menuAction;
window.menuAction=action=>{if(['undo','redo'].includes(action)&&textInput(document.activeElement)){document.execCommand(action);if(document.activeElement.id==='simulationCode'&&doc.simulation?.code!==$('simulationCode').value)$('simulationCode').dispatchEvent(new Event('input'));return;}if(simulationMode&&simulationMutationActions.has(action))return;drawingMenuAction(action);};
const drawingClipboard=window.componentClipboard;
window.componentClipboard=command=>simulationMode&&!textInput(document.activeElement)?false:drawingClipboard(command);
window.addEventListener('keydown',event=>{
  if(simulationMode&&!textInput(event.target)&&['Delete','Backspace','r','R','F2','z','Z','d','D'].includes(event.key)){
    event.preventDefault();event.stopImmediatePropagation();
  }
},true);

window.paintSimulation=simulationPaint;
window.exitSimulationForProject=()=>{
  clearTimeout(simulationTimer);simulationEpoch++;
  if(simulationMode||simulationState)simulationCall('stop').catch(()=>{});
  simulationMode=false;simulationReadingPart=null;simulationState=null;heldSimulationButton=null;simulationVisuals=null;simulationGPIOState=null;simulationTopology=null;simulationRunningCode=null;
  simulationRunOwner=null;simulationProject=null;simulationAnalysis=null;simulationRuntimeReady=false;
  document.body.classList.remove('simulation-mode');$('simulationPane').hidden=true;
  $('drawingMode').setAttribute('aria-pressed','true');$('simulateMode').setAttribute('aria-pressed','false');
  for(const id of simulationMutationActions)$(id).disabled=false;
  $('simulationConsole').textContent='';$('simulationReference').textContent='';$('simulationWarnings').textContent='';$('simulationMeasurements').textContent='';$('simulationGPIO').textContent='';$('simulationError').hidden=true;
};

let simulationTopology=null;
let gutterCode, gutterWidth, gutterWrap;
function updatePythonGutter() {
  const editor = $('simulationCode'), gutter = $('simulationLineNumbers');
  const wrap = editor.wrap === 'soft';
  const style = getComputedStyle(editor);
  const width = Math.max(0, editor.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
  gutter.style.height = editor.clientHeight + 'px';
  if (gutterCode !== editor.value || gutterWidth !== width || gutterWrap !== wrap) {
    const lines = editor.value.split('\n');
    if (wrap && width) {
      gutter.style.setProperty('--python-wrap-width', width + 'px');
      const rows = document.createDocumentFragment();
      lines.forEach((line, index) => {
        const row = document.createElement('span');
        row.className = 'python-wrap-line';
        row.dataset.line = index + 1;
        const text = document.createElement('span');
        text.textContent = line || ' ';
        row.append(text);
        rows.append(row);
      });
      gutter.replaceChildren(rows);
    } else {
      gutter.textContent = lines.map((_, index) => index + 1).join('\n');
    }
    gutterCode = editor.value;
    gutterWidth = width;
    gutterWrap = wrap;
  }
  gutter.scrollTop = editor.scrollTop;
}

function setPythonWrap(enabled) {
  $('simulationCode').wrap = enabled ? 'soft' : 'off';
  updatePythonGutter();
}

new ResizeObserver(updatePythonGutter).observe($('simulationCode'));

function simulationEditorStatus(){
  const editor=$('simulationCode'),before=editor.value.slice(0,editor.selectionStart),lines=before.split('\n');
  $('simulationCursor').textContent=tr('Zeile {0}, Spalte {1}',lines.length,lines.at(-1).length+1);
  updatePythonGutter();
  const pending=$('simulationExecution').value==='python'&&simulationState?.state==='running'&&simulationRunningCode!==editor.value;
  $('simulationCodeState').textContent=pending?tr('Änderungen werden beim nächsten Start übernommen.'):'';
}
$('simulationCode').addEventListener('keyup',simulationEditorStatus);
$('simulationCode').addEventListener('click',simulationEditorStatus);
$('simulationCode').addEventListener('scroll',()=>{$('simulationLineNumbers').scrollTop=$('simulationCode').scrollTop;});
async function replaceSimulationCode(code){
  if($('simulationCode').value&&$('simulationCode').value!==code&&!await native('confirm',{message:tr('Vorhandenen Pythoncode ersetzen?'),detail:tr('Speichere deinen Code vorher als Projekt oder Pythondatei.')}))return false;
  checkpoint();$('simulationCode').value=code;$('simulationCode').dispatchEvent(new Event('input'));return true;
}
$('openPython').onclick=async()=>{try{const file=await native('openPython');if(file)await replaceSimulationCode(file.text.replace(/^\uFEFF/,''));}catch(e){toast(e.message);}};
$('savePython').onclick=async()=>{try{if(await native('savePython',{text:$('simulationCode').value,name:doc.title}))toast(tr('Pythonprogramm gespeichert.'));}catch(e){toast(e.message);}};
const simulationExamples={traffic:simulationDefaultCode,blink:`import RPi.GPIO as GPIO
from time import sleep

GPIO.setmode(GPIO.BCM)
GPIO.setup(17, GPIO.OUT)

try:
    while True:
        GPIO.output(17, GPIO.HIGH)
        sleep(0.5)
        GPIO.output(17, GPIO.LOW)
        sleep(0.5)
finally:
    GPIO.cleanup()
`,pwm:`from gpiozero import PWMLED
from time import sleep

led = PWMLED(17)
while True:
    for brightness in range(101):
        led.value = brightness / 100
        sleep(0.03)
    for brightness in range(100, -1, -1):
        led.value = brightness / 100
        sleep(0.03)
`};
$('loadSimulationExample').onclick=async()=>{try{if(await replaceSimulationCode(simulationExamples[$('simulationExample').value]))simulationLog(tr('Beispiel geladen. Die GPIO-Nummern müssen zu deiner Schaltung passen.')+'\n');}catch(e){toast(e.message);}};
