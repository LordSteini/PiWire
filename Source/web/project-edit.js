(function (root) {
'use strict';
const C = typeof module === 'undefined' ? root.PiWire : require('./core.js');
const partFields = ['name', 'value', 'x', 'y', 'rotation', 'pins', 'piPins', 'color',
  'hideName', 'hideValue', 'symbol', 'simulationModel', 'parameters'];
const wireFields = ['a', 'b', 'color', 'bends', 'manual'];
function fields(target, changes, allowed) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw Error('Expected an object of editable fields');
  for (const [key, value] of Object.entries(changes)) {
    if (!allowed.includes(key)) throw Error('Field cannot be edited: ' + key);
    if (value === null && (['hideName', 'hideValue', 'symbol', 'simulationModel', 'parameters', 'manual'].includes(key) ||
        (key === 'color' && allowed === partFields))) delete target[key];
    else target[key] = value;
  }
}
function find(items, id) {
  const item = items.find(entry => entry.id === id);
  if (!item) throw Error('Unknown ID: ' + id);
  return item;
}
function apply(project, operations) {
  const doc = C.importDoc(project);
  const added = [];
  for (const operation of operations) {
    switch (operation.op) {
      case 'set_title':
        doc.title = operation.title;
        break;
      case 'set_program':
        if (operation.code === null) delete doc.simulation;
        else doc.simulation = {version: 1, code: operation.code};
        break;
      case 'add_part': {
        const {id, kind, x, y, symbol, changes = {}} = operation;
        if (kind ? !C.catalog.some(part => part.kind === kind) : !symbol) throw Error('Choose a component kind or custom symbol');
        if (kind && symbol) throw Error('Choose either a component kind or custom symbol');
        const part = symbol ? C.makeSymbol(symbol, x, y) : C.make(kind, x, y);
        if (id !== undefined) part.id = id;
        fields(part, changes, partFields);
        doc.parts.push(part);
        added.push(part.id);
        break;
      }
      case 'update_part':
        fields(find(doc.parts, operation.id), operation.changes, partFields);
        break;
      case 'remove_part':
        find(doc.parts, operation.id);
        doc.parts = doc.parts.filter(part => part.id !== operation.id);
        doc.wires = doc.wires.filter(wire => wire.a.part !== operation.id && wire.b.part !== operation.id);
        break;
      case 'add_wire': {
        const {id = C.id(), a, b, changes = {}} = operation;
        const wire = {id, a, b, color: '#23323b', bends: []};
        fields(wire, changes, wireFields);
        doc.wires.push(wire);
        added.push(wire.id);
        break;
      }
      case 'update_wire':
        fields(find(doc.wires, operation.id), operation.changes, wireFields);
        break;
      case 'remove_wire':
        find(doc.wires, operation.id);
        doc.wires = doc.wires.filter(wire => wire.id !== operation.id);
        break;
      case 'auto_route': {
        const wire = find(doc.wires, operation.id);
        wire.bends = [];
        delete wire.manual;
        break;
      }
      case 'move_wire_segment':
      case 'move_wire_corner': {
        const validated = C.importDoc(doc);
        const wire = find(doc.wires, operation.id);
        const index = doc.wires.indexOf(wire);
        const routes = C.routes(validated);
        const points = routes[index];
        const {point, dx, dy} = operation;
        const segment = operation.op === 'move_wire_segment';
        if (!points[point + 1] || (!segment && !points[point - 1])) throw Error('Unknown wire segment or corner');
        const move = segment ? C.moveSegment : C.moveCorner;
        const updated = move(points, point, {x: dx, y: dy});
        const others = routes.filter((_, position) => position !== index);
        if (C.selfOverlap(updated) > C.selfOverlap(points) ||
            C.overlapLength(updated, others) > C.overlapLength(points, others)) throw Error('The moved wire would overlap');
        wire.bends = updated.slice(1, -1);
        wire.manual = true;
        break;
      }
      case 'split_wire': {
        const validated = C.importDoc(doc);
        const wire = find(doc.wires, operation.id);
        const points = C.routes(validated)[doc.wires.indexOf(wire)];
        if (!points[operation.segment + 1]) throw Error('Unknown wire segment');
        const split = C.splitPoint(points, operation.segment, {x: operation.x, y: operation.y});
        if (!split) throw Error('The requested segment cannot be split at that point');
        const junction = C.splitWire(doc, wire, points, operation.segment, split);
        if (!junction) throw Error('The requested segment cannot be split');
        added.push(junction.part);
        break;
      }
      default:
        throw Error('Unknown edit operation: ' + operation.op);
    }
  }
  return {project: C.importDoc(doc), added};
}
const api = {apply};
if (typeof module !== 'undefined') module.exports = api;
root.PiWireProjectEdit = api;
})(typeof window === 'undefined' ? globalThis : window);
