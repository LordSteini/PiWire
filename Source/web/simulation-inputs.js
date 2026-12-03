'use strict';
const liveInputFields={pot:'position',ldr:'illuminance',ntc:'temperature',ptc:'temperature',photodiode:'illuminance',phototransistor:'illuminance',sensor:'outputVoltage',tempSensor:'temperature',lightSensor:'illuminance'};
let liveInputKey='',liveInputBusy=false;
const inputControls=simulationControls;
simulationControls=function(){
  inputControls();const active=!!simulationState?.active&&$('simulationExecution').value!=='transient';
  const parts=doc.parts.filter(p=>liveInputFields[p.kind]);$('liveInputPanel').hidden=!active||!parts.length;
  const key=parts.map(p=>p.id).join(',');
  if(key!==liveInputKey){
    liveInputKey=key;$('liveInputs').textContent='';
    for(const part of parts){
      const field=liveInputFields[part.kind],spec=C.template(part.kind).parameters.find(p=>p.key===field);
      const form=document.createElement('form');form.className='live-input';form.dataset.part=part.id;
      const label=document.createElement('label'),input=document.createElement('input'),button=document.createElement('button');
      input.type='number';input.min=String(spec.min);input.max=String(spec.max);input.step='any';input.value=String(part.parameters?.[field]??spec.value);input.required=true;input.dataset.liveParameter=field;
      label.textContent=part.name+' · '+tr(spec.label)+(spec.unit?' ('+spec.unit+')':'');label.append(input);button.textContent=tr('Apply to run');button.type='submit';
      form.append(label,button);$('liveInputs').append(form);
      form.onsubmit=async event=>{
        event.preventDefault();if(!form.reportValidity()||simulationBusy||liveInputBusy||!simulationState?.active)return;
        const epoch=simulationEpoch;liveInputBusy=true;simulationControls();$('liveInputMessage').textContent='';
        try{const result=await simulationCall('input',{part:part.id,parameter:field,value:input.valueAsNumber});if(epoch===simulationEpoch)simulationResult(result);}
        catch(error){if(epoch===simulationEpoch)$('liveInputMessage').textContent=error.message;}
        finally{liveInputBusy=false;simulationControls();}
      };
    }
  }
  for(const form of $('liveInputs').querySelectorAll('form')){
    const input=form.querySelector('input'),value=simulationState?.inputs?.[form.dataset.part]?.[input.dataset.liveParameter];
    if(value!==undefined&&document.activeElement!==input&&!liveInputBusy)input.value=String(value);
    for(const control of form.elements)control.disabled=simulationBusy||liveInputBusy||!active;
  }
};
const inputExit=window.exitSimulationForProject;
window.exitSimulationForProject=()=>{liveInputKey='';$('liveInputMessage').textContent='';inputExit();};
