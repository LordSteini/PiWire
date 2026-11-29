'use strict';
let simulationMode=false, simulationBusy=false, simulationTimer=null, simulationState=null, simulationEpoch=0;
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
function simulationLog(text) {
  if(!text)return;
  const console=$('simulationConsole');
  console.textContent=(console.textContent+text).slice(-32000);
  console.scrollTop=console.scrollHeight;
}
function simulationPaint() {
  if(!simulationMode||!simulationState)return;
  const measurements=new Map((simulationState.measurements||[]).map(m=>[m.id,m]));
  const warnings=new Set((simulationState.warnings||[]).map(w=>w.part));
  const compiled=PiWireSimulation.compile(doc);
  for(const part of doc.parts) {
    const group=[...$('scene').querySelectorAll('[data-part]')].find(node=>node.dataset.part===part.id);
    if(!group)continue;
    const model=compiled.parts.find(p=>p.id===part.id)?.model;
    group.classList.toggle('simulation-unsupported',model==='none');
    group.classList.toggle('simulation-warning',warnings.has(part.id));
    const measurement=measurements.get(part.id);
    if(model==='led') {
      const brightness=Math.min(1,Math.max(0,(measurement?.current||0)/.008));
      group.style.filter=brightness>.01?`drop-shadow(0 0 ${3+brightness*7}px ${part.color||'#bd2c43'})`:'';
      const triangle=group.querySelector('path[fill="currentColor"]');
      if(triangle)triangle.setAttribute('fill-opacity',String(.05+brightness*.9));
    }
    if(['switch','button','closedSwitch','changeover'].includes(model)) {
      group.classList.add('simulation-switch');
      group.setAttribute('role','button');group.setAttribute('tabindex','0');
      group.setAttribute('aria-label',part.name);group.setAttribute('aria-pressed',String(!!simulationState.switches?.[part.id]));
      if(simulationState.switches?.[part.id])group.classList.add('simulation-closed');
    }
    if(measurement&&part.kind!=='junction') {
      const text=document.createElementNS('http://www.w3.org/2000/svg','text');
      text.setAttribute('x','0');text.setAttribute('y','68');text.setAttribute('text-anchor','middle');
      text.setAttribute('class','simulation-reading');
      text.textContent=`${measurement.voltage.toFixed(2)} V · ${(measurement.current*1000).toFixed(2)} mA`;
      group.append(text);
    }
  }
}
function simulationResult(result) {
  simulationState=result;
  simulationLog(result.console);
  const labels={running:'Läuft',completed:'Beendet',idle:'Bereit',error:'Fehler'};
  $('simulationStatus').textContent=tr(labels[result.state]||'Bereit');
  const warnings=result.warnings||[];
  $('simulationWarnings').textContent=warnings.map(w=>{
    const part=doc.parts.find(p=>p.id===w.part);
    return w.code==='unsupported'?tr('Nicht simuliert: {0}',part?.name||''):
      w.code==='gpio-overload'?tr('GPIO {0}: Stromgrenze überschritten.',w.gpio):tr('Überlastung: {0}',part?.name||'');
  }).join('\n');
  const rows=(result.measurements||[]).map(m=>{
    const part=doc.parts.find(p=>p.id===m.id);
    return `<tr><td>${C.esc(part?.name||'')}</td><td>${m.voltage.toFixed(2)}</td><td>${(m.current*1000).toFixed(2)}</td><td>${(m.power*1000).toFixed(2)}</td></tr>`;
  });
  $('simulationMeasurements').innerHTML=rows.join('');
  render(false);
}
async function simulationStop() {
  clearTimeout(simulationTimer);simulationTimer=null;simulationEpoch++;heldSimulationButton=null;
  const result=await simulationCall('stop');
  if(simulationMode)simulationResult(result);
}
function simulationSchedule(epoch) {
  if(!simulationMode||epoch!==simulationEpoch)return;
  simulationTimer=setTimeout(async()=>{
    try {
      const result=await simulationCall('poll');
      if(epoch!==simulationEpoch)return;
      simulationResult(result);simulationSchedule(epoch);
    } catch(error){simulationLog(error.message+'\n');$('simulationStatus').textContent=tr('Fehler');}
  },100);
}
async function simulationSetMode(enabled) {
  if(simulationBusy||enabled===simulationMode)return;
  simulationBusy=true;
  try {
    if(tourPreview)finishTour();
    if(!enabled)await simulationStop();
    simulationMode=enabled;cancelWire();selected=null;
    document.body.classList.toggle('simulation-mode',enabled);
    $('simulationPane').hidden=!enabled;
    $('drawingMode').setAttribute('aria-pressed',String(!enabled));
    $('simulateMode').setAttribute('aria-pressed',String(enabled));
    for(const id of simulationMutationActions)$(id).disabled=enabled;
    if(enabled) {
      $('simulationCode').value=doc.simulation?.code??simulationDefaultCode;
      if(!doc.simulation)simulationLog(tr('Das Beispielprogramm passt zur mitgelieferten Ampel.')+'\n');
      try {
        const status=await simulationCall('status');
        $('simulationStatus').textContent=status.ngspice?tr('Bereit'):tr('ngspice fehlt');
        if(!status.ngspice)simulationLog(tr('Das App-Paket ist unvollständig: Die mitgelieferte Simulationslaufzeit fehlt.')+'\n');
        if(!status.gpiozero)simulationLog(tr('gpiozero ist nicht installiert. RPi.GPIO ist verfügbar.')+'\n');
      } catch(error){simulationLog(error.message+'\n');$('simulationStatus').textContent=tr('Laufzeit fehlt');}
    }
    setView();render(false);inspect();
  } finally{simulationBusy=false;}
}
$('drawingMode').onclick=()=>simulationSetMode(false).catch(e=>toast(e.message));
$('simulateMode').onclick=()=>simulationSetMode(true).catch(e=>toast(e.message));
$('simulationStart').onclick=async()=>{
  if(simulationBusy)return;
  simulationBusy=true;
  try {
    await simulationStop();
    $('simulationConsole').textContent='';
    const result=await simulationCall('start',{circuit:PiWireSimulation.compile(doc),code:$('simulationCode').value});
    simulationResult(result);simulationSchedule(simulationEpoch);
  }catch(error){simulationLog(error.message+'\n');$('simulationStatus').textContent=tr('Fehler');}
  finally{simulationBusy=false;}
};
$('simulationStop').onclick=()=>simulationStop().catch(e=>simulationLog(e.message+'\n'));
$('simulationReset').onclick=async()=>{try{await simulationStop();simulationState=null;$('simulationConsole').textContent='';$('simulationWarnings').textContent='';$('simulationMeasurements').textContent='';render(false);}catch(e){simulationLog(e.message+'\n');}};
$('simulationCode').oninput=()=>{if($('simulationCode').value.length>200000)return;doc.simulation={version:1,code:$('simulationCode').value};changed();};
$('simulationCode').onkeydown=event=>{
  if(event.key==='Tab'){event.preventDefault();const t=event.target;t.setRangeText('    ',t.selectionStart,t.selectionEnd,'end');t.dispatchEvent(new Event('input'));}
};
// Capture before editor handlers: simulation never changes topology or routing.
document.addEventListener('click',event=>{
  if(!simulationMode)return;
  const button=event.target.closest('button');
  if(button&&simulationMutationActions.has(button.id)){event.preventDefault();event.stopImmediatePropagation();}
},true);
let heldSimulationButton=null;
async function simulationSwitch(part,closed) {
  if(!simulationState)return;
  try{const epoch=simulationEpoch;const result=await simulationCall('switch',{part,closed});if(epoch===simulationEpoch)simulationResult(result);}catch(e){simulationLog(e.message+'\n');}
}
$('canvas').addEventListener('pointerdown',event=>{
  if(!simulationMode)return;
  event.stopImmediatePropagation();event.preventDefault();
  const part=doc.parts.find(p=>p.id===event.target.closest('[data-part]')?.dataset.part);
  const model=part?.simulationModel??part?.kind;
  if(model==='button'){heldSimulationButton=part.id;simulationSwitch(part.id,true);}
  else if(['switch','closedSwitch','changeover'].includes(model))simulationSwitch(part.id,!simulationState?.switches?.[part.id]);
},true);
function releaseSimulationButton(){if(heldSimulationButton){const part=heldSimulationButton;heldSimulationButton=null;simulationSwitch(part,false);}}
window.addEventListener('pointerup',releaseSimulationButton,true);
window.addEventListener('pointercancel',releaseSimulationButton,true);
window.addEventListener('blur',releaseSimulationButton);
$('canvas').addEventListener('keydown',event=>{
  if(!simulationMode||![' ','Enter'].includes(event.key))return;
  const id=event.target.closest('[data-part]')?.dataset.part;
  const part=doc.parts.find(p=>p.id===id),model=part?.simulationModel??part?.kind;
  if(!id||!['button','switch','closedSwitch','changeover'].includes(model))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(event.repeat)return;
  if(model==='button'){heldSimulationButton=id;simulationSwitch(id,true);}
  else simulationSwitch(id,!simulationState?.switches?.[id]);
},true);
window.addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key))releaseSimulationButton();},true);
// Native menu and keyboard commands must obey the same mode restrictions.
const drawingMenuAction=window.menuAction;
window.menuAction=action=>{if(simulationMode&&simulationMutationActions.has(action))return;drawingMenuAction(action);};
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
  simulationMode=false;simulationState=null;heldSimulationButton=null;
  document.body.classList.remove('simulation-mode');$('simulationPane').hidden=true;
  $('drawingMode').setAttribute('aria-pressed','true');$('simulateMode').setAttribute('aria-pressed','false');
  for(const id of simulationMutationActions)$(id).disabled=false;
  $('simulationConsole').textContent='';$('simulationWarnings').textContent='';$('simulationMeasurements').textContent='';
};
