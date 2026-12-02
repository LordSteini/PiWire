/* Electrical topology and preflight checks shared by the desktop and MCP. */
(function(root) {
'use strict';
const C = typeof module === 'undefined' ? root.PiWire : require('./core.js');
const models = C.simulationModels;
function compile(project) {
  const doc = C.importDoc(project), parent = new Map(), keys = new Map(), connected = new Set();
  const key = (part, pin) => JSON.stringify([part, String(pin)]);
  const find = x => { if (!parent.has(x)) parent.set(x,x); if(parent.get(x)!==x) parent.set(x,find(parent.get(x))); return parent.get(x); };
  const join = (a,b) => parent.set(find(a),find(b));
  for (const part of doc.parts) for(const pin of C.ports(part)) find(key(part.id,pin.key));
  find('GND');
  for (const part of doc.parts) {
    if(part.kind==='ground') join(key(part.id,'0'),'GND');
    if(part.kind==='pi') for(const pin of part.piPins) if(C.pins[pin-1]==='GND') join(key(part.id,pin),'GND');
  }
  for(const wire of doc.wires) {
    const a=key(wire.a.part,wire.a.pin),b=key(wire.b.part,wire.b.pin);
    join(a,b);connected.add(a);connected.add(b);
  }
  keys.set(find('GND'),0);
  const node = (part,pin) => {const r=find(key(part,pin));if(!keys.has(r))keys.set(r,keys.size);return keys.get(r);};
  const parts = doc.parts.map(part => ({id:part.id, name:part.name, kind:part.kind,
    model:C.simulationInfo(part).model, value:part.value,
    parameters:Object.fromEntries((C.template(part.kind)?.parameters||[]).filter(p=>p.simulated).map(p=>[p.key,part.parameters?.[p.key]??p.value])),
    color:part.color, nodes:C.ports(part).map(pin=>node(part.id,pin.key)),
    pins:part.kind==='pi' ? part.piPins : undefined}));
  if(parts.filter(p=>p.kind==='pi').length>1) throw Error('Simulation supports one Raspberry Pi per circuit.');
  const issues=[];
  for(const part of parts) {
    if(part.model==='none')issues.push({code:'unsupported',severity:'error',part:part.id});
    if(['battery','supply'].includes(part.model)&&part.nodes[0]===part.nodes[1])issues.push({code:'shorted-source',severity:'error',part:part.id});
    if(!['pi','ground','junction','none'].includes(part.model)) {
      const original=doc.parts.find(p=>p.id===part.id);
      const open=C.ports(original).filter(pin=>!connected.has(key(part.id,pin.key))).map(pin=>pin.label);
      if(open.length)issues.push({code:'unconnected',severity:'warning',part:part.id,pins:open});
    }
  }
  return {version:1, parts, nodeCount:keys.size, issues};
}
function analyze(project) {
  const circuit=compile(project), unsupported=circuit.parts.filter(p=>p.model==='none');
  return {circuit,issues:circuit.issues,ready:!circuit.issues.some(i=>i.severity==='error'),
    supported:circuit.parts.length-unsupported.length,total:circuit.parts.length,hasPi:circuit.parts.some(p=>p.model==='pi')};
}
const api={compile,analyze,models};
if(typeof module!=='undefined')module.exports=api;
root.PiWireSimulation=api;
})(typeof window==='undefined'?globalThis:window);
