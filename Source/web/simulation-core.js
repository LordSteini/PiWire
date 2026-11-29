/* Electrical topology is independent of the renderer and language adapters. */
(function(root) {
'use strict';
const C = typeof module === 'undefined' ? root.PiWire : require('./core.js');
const models = ['none', 'resistor', 'led', 'diode', 'switch', 'button', 'supply', 'voltmeter', 'ammeter'];
const supported = new Set([...models.slice(1), 'pi', 'ground', 'junction', 'battery', 'closedSwitch', 'changeover']);
function compile(project) {
  const doc = C.importDoc(project), parent = new Map(), keys = new Map();
  const key = (part, pin) => JSON.stringify([part, String(pin)]);
  const find = x => { if (!parent.has(x)) parent.set(x,x); if(parent.get(x)!==x) parent.set(x,find(parent.get(x))); return parent.get(x); };
  const join = (a,b) => parent.set(find(a),find(b));
  for (const part of doc.parts) for(const pin of C.ports(part)) find(key(part.id,pin.key));
  find('GND');
  for (const part of doc.parts) {
    if(part.kind==='ground') join(key(part.id,'0'),'GND');
    if(part.kind==='pi') for(const pin of part.piPins) if(C.pins[pin-1]==='GND') join(key(part.id,pin),'GND');
  }
  for(const wire of doc.wires) join(key(wire.a.part,wire.a.pin),key(wire.b.part,wire.b.pin));
  keys.set(find('GND'),0);
  const node = (part,pin) => {const r=find(key(part,pin));if(!keys.has(r))keys.set(r,keys.size);return keys.get(r);};
  const parts = doc.parts.map(part => ({id:part.id, name:part.name, kind:part.kind,
    model:part.simulationModel ?? (supported.has(part.kind) ? part.kind : 'none'), value:part.value,
    color:part.color, nodes:C.ports(part).map(pin=>node(part.id,pin.key)),
    pins:part.kind==='pi' ? part.piPins : undefined}));
  if(parts.filter(p=>p.kind==='pi').length>1) throw Error('Simulation supports one Raspberry Pi per circuit.');
  return {version:1, parts, nodeCount:keys.size};
}
const api={compile,models};
if(typeof module!=='undefined')module.exports=api;
root.PiWireSimulation=api;
})(typeof window==='undefined'?globalThis:window);
