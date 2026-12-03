import path from 'node:path';
import {parseArgs} from 'node:util';
import {readFile} from 'node:fs/promises';
import {McpServer} from '@modelcontextprotocol/server';
import {serveStdio} from '@modelcontextprotocol/server/stdio';
import {z} from 'zod';
import C from '../web/core.js';
import i18n from '../web/i18n.js';
import Edit from '../web/project-edit.js';
import Topology from '../web/simulation-core.js';
import TraceData from '../web/trace-data.js';
import {Workspace, canonicalWorkspace, conflict} from './workspace.mjs';
import {PythonHost} from './python.mjs';
import {LiveEditor} from './live.mjs';
import {schematic, symbolPreview, png, pdf} from './render.mjs';

const file = z.string().min(1).max(4096);
const id = z.string().min(1).max(200);
const rev = z.string().min(1).max(128);
const target = z.union([z.strictObject({path: file}), z.strictObject({document: z.uuid()})]);
const coordinate = z.number().gt(-20000).lt(20000);
const point = z.strictObject({x: coordinate, y: coordinate});
const endpoint = z.strictObject({part: id, pin: z.string().max(80)});
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const code = z.string().refine(value => Buffer.byteLength(value) <= 200_000, 'Python programs may be at most 200 KB');
const symbol = z.strictObject({
  version: z.literal(1), name: z.string().min(1).max(100),
  shapes: z.array(z.strictObject({type: z.enum(['line','rect','ellipse']),
    x1: coordinate, x2: coordinate, y1: coordinate, y2: coordinate})).min(1).max(100),
  pins: z.array(z.strictObject({label: z.string().min(1).max(80), x: coordinate, y: coordinate,
    dx: z.number().int().min(-1).max(1), dy: z.number().int().min(-1).max(1)})).max(40),
});
const partFields = z.strictObject({
  ...point.shape, name: z.string().max(200), value: z.string().max(500),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  pins: z.array(z.string().max(80)).max(40), piPins: z.array(z.number().int().min(1).max(40)).min(1).max(40),
  color: color.nullable(), hideName: z.boolean().nullable(), hideValue: z.boolean().nullable(),
  parameters: z.record(z.string(), z.number().finite()).nullable(),
  symbol: symbol.nullable(), simulationModel: z.enum(Topology.models).nullable(),
}).partial();
const wireFields = z.strictObject({
  a: endpoint, b: endpoint, color, bends: z.array(point).max(1000), manual: z.boolean().nullable(),
}).partial();
const operation = z.discriminatedUnion('op', [
  z.strictObject({op: z.literal('set_title'), title: z.string().max(200)}),
  z.strictObject({op: z.literal('set_program'), code: code.nullable()}),
  z.strictObject({op: z.literal('add_part'), ...point.shape, id: id.optional(), kind: z.enum(C.catalog.map(p => p.kind)).optional(),
    symbol: symbol.optional(), changes: partFields.optional()}),
  z.strictObject({op: z.literal('update_part'), id, changes: partFields}),
  z.strictObject({op: z.literal('remove_part'), id}),
  z.strictObject({op: z.literal('add_wire'), id: id.optional(), a: endpoint, b: endpoint, changes: wireFields.optional()}),
  z.strictObject({op: z.literal('update_wire'), id, changes: wireFields}),
  z.strictObject({op: z.literal('remove_wire'), id}),
  z.strictObject({op: z.literal('auto_route'), id}),
  ...['move_wire_segment', 'move_wire_corner'].map(op => z.strictObject({
    op: z.literal(op), id, point: z.number().int().nonnegative(), dx: coordinate, dy: coordinate,
  })),
  z.strictObject({op: z.literal('split_wire'), id, segment: z.number().int().nonnegative(), ...point.shape}),
]);
const rect = z.strictObject({...point.shape, w: z.number().min(1).max(50000), h: z.number().min(1).max(50000)});
const dimensions = z.number().int().min(256).max(2560);
const formats = new Map([['svg', '.svg'], ['png', '.png'], ['pdf', '.pdf']]);
const pretty = value => JSON.stringify(value, null, 2) + '\n';
const idle = () => ({state: 'idle', gpio: [], measurements: [], warnings: [], console: '', errorLine: null, switches: {}});
const parses = value => JSON.parse(value.replace(/^\uFEFF/, ''));
globalThis.piWireTranslate = i18n.english;

function jsonResult(value) {
  return {structuredContent: value, content: [{type: 'text', text: JSON.stringify(value)}]};
}

function createServer(workspace, python, live, version, permissions) {
  const mcp = new McpServer({name: 'piwire', version}, {instructions:
    'Use a workspace-relative path for saved projects. Call editor_status for explicitly shared live documents. Read the current revision before writes and simulation starts. A saved path and a live document are distinct targets.'});
  const running = new Map();
  let simulationQueue = Promise.resolve();
  let closing = false;
  function serial(action) {
    const next = simulationQueue.then(() => {
      if (closing) throw Error('PiWire is disconnecting');
      return action();
    });
    simulationQueue = next.catch(() => {});
    return next;
  }
  async function close() {
    closing = true;
    // Terminate Python first so pending requests unblock.
    await Promise.allSettled([...running.values()].map(run => run.host.close()));
    await Promise.allSettled([simulationQueue, python.close()]);
    await live.close();
  }

  function tool(name, description, shape, handler, writes = false, destructive = false) {
    mcp.registerTool(name, {description, inputSchema: z.strictObject(shape), annotations: {
      readOnlyHint: !writes, destructiveHint: destructive, openWorldHint: false,
    }}, async args => {
      try {
        if (closing) throw Error('PiWire is disconnecting');
        const mutatesProject = writes && !name.startsWith('simulation_') &&
          (name !== 'symbol_render' || args.output);
        if (permissions.readOnly && mutatesProject) throw Error('This MCP connection is read-only');
        if (permissions.noPython && name === 'simulation_start' && args.mode === 'python') {
          throw Error('Python execution is disabled for this MCP connection');
        }
        const result = await handler(args);
        return result?.content ? result : jsonResult(result);
      } catch (error) {
        return {isError: true, content: [{type: 'text', text: error.message || 'PiWire request failed'}]};
      }
    });
  }

  async function readProject(input) {
    if (input.document) return live.request(input.document, 'read');
    const data = await workspace.read(input.path, ['.piwire']);
    return {path: data.path, revision: data.revision, project: C.importDoc(parses(data.text))};
  }
  async function renderResult(svg, format, destination, expected, size) {
    const bytes = format === 'svg' ? Buffer.from(svg) : format === 'pdf' ? await pdf(svg) : png(svg, size);
    const output = {format, bytes: bytes.length};
    if (destination) {
      Object.assign(output, await workspace.write(destination, [formats.get(format)], bytes, expected ?? null));
    }
    const result = jsonResult(output);
    if (format === 'png') result.content.unshift({type: 'image', data: bytes.toString('base64'), mimeType: 'image/png'});
    return result;
  }

  tool('workspace_list', 'List supported PiWire project, symbol, Python and export files.', {
    directory: file.optional(), after: file.optional(), limit: z.number().int().min(1).max(500).optional(),
  }, args => workspace.list(args.directory, args.after, args.limit));
  tool('component_catalog', 'List component kinds, default labels, pin templates and supported custom simulation models.', {}, () => ({
    parts: C.catalog.map(part => ({...part, name: i18n.english(part.name), value: i18n.english(part.value)})),
    gpio: C.pins.map((label, index) => ({pin: index + 1, label})), models: Topology.models,
  }));
  tool('project_read', 'Read a PiWire project, including its Python program and revision.', {target}, args => readProject(args.target));
  tool('project_geometry', 'Inspect available terminal keys, port coordinates, and routed wire segments for a project.', {
    target, id: id.optional(),
  }, async args => {
    const data = await readProject(args.target);
    return {
      revision: data.revision,
      parts: data.project.parts.filter(p => !args.id || p.id === args.id).map(part => ({id: part.id, ports: C.ports(part)})),
      wires: C.routes(data.project).flatMap((points, index) => {
        const wire = data.project.wires[index];
        return !args.id || args.id === wire.id ? [{id: wire.id, points}] : [];
      }),
    };
  });
  tool('project_create', 'Create a new project from a blank, LED or traffic-light template, or save a copy of a project.', {
    path: file, title: z.string().max(200).optional(), template: z.enum(['blank','circuit','lamp','transistor','rc','motor','logic','bus','adc','led','traffic_light']).optional(),
    source: target.optional(),
  }, async args => {
    if (args.source && args.template) throw Error('Choose a project source or a template');
    let project;
    if (args.source) project = (await readProject(args.source)).project;
    else if (!args.template || args.template === 'blank') project = C.blankProject();
    else if(args.template==='circuit')project=C.blankProject(false);
    else if(args.template==='lamp')project=C.lampExample();
    else if(args.template==='transistor')project=C.transistorExample();
    else if(args.template==='rc')project=C.rcExample();
    else if(args.template==='motor')project=C.motorExample();
    else if(args.template==='logic')project=C.counterExample();
    else if(args.template==='bus')project=C.busExample();
    else if(args.template==='adc')project=C.adcExample();
    else {
      const fixture = args.template === 'led' ? 'Beispiel-LED.piwire' : 'Beispiel-Ampel.piwire';
      project = C.importDoc(parses(await readFile(new URL('../' + fixture, import.meta.url), 'utf8')));
    }
    if (args.title !== undefined) project.title = args.title;
    return workspace.write(args.path, ['.piwire'], pretty(project));
  }, true);
  tool('project_apply', 'Apply a validated batch of edits to one project revision. IDs supplied for new parts can be referenced later in the same batch.', {
    target, revision: rev, operations: z.array(operation).min(1).max(300),
  }, async args => {
    if (args.target.document) return live.request(args.target.document, 'apply', args);
    const data = await readProject(args.target);
    if (data.revision !== args.revision) throw conflict();
    const {project, added} = Edit.apply(data.project, args.operations);
    const result = await workspace.write(data.path, ['.piwire'], pretty(project), data.revision);
    return {...result, added};
  }, true, true);
  tool('editor_status', 'Discover documents explicitly shared by a running PiWire editor in this workspace.', {}, async () => ({documents: await live.list()}));
  tool('editor_save', 'Save the current revision of a shared live document. Provide a new relative .piwire path to save an untitled project or a new copy.', {
    document: z.uuid(), revision: rev, path: file.optional(),
  }, args => live.request(args.document, 'save', args), true, true);
  tool('editor_history', 'Undo or redo a change in a shared live editor at the supplied revision.', {
    document: z.uuid(), revision: rev, direction: z.enum(['undo', 'redo']),
  }, args => live.request(args.document, 'history', args), true, true);

  tool('file_read', 'Read a Python program or editable custom symbol and its revision.', {
    path: file,
  }, async args => {
    const data = await workspace.read(args.path, ['.py', '.piwire-symbol']);
    if (path.extname(args.path).toLowerCase() === '.piwire-symbol') return {path: data.path, revision: data.revision, symbol: C.readSymbol(parses(data.text))};
    return data;
  });
  tool('python_write', 'Create or replace a Python source file. Set revision to null to create. Does not execute code.', {
    path: file, revision: rev.nullable(), text: code,
  }, args => workspace.write(args.path, ['.py'], args.text, args.revision), true, true);
  tool('symbol_write', 'Create or replace an editable custom symbol. Set revision to null to create.', {
    path: file, revision: rev.nullable(), symbol,
  }, args => workspace.write(args.path, ['.piwire-symbol'], pretty(C.readSymbol(args.symbol)), args.revision), true, true);
  tool('render', 'Render a project as an inline PNG, optionally cropped or with simulation measurements.', {
    target, area: rect.optional(), simulation: z.boolean().optional(), size: dimensions.optional(),
  }, async args => {
    const data = args.simulation ? await simulationView(args.target) : await readProject(args.target);
    return renderResult(schematic(data.project, args.area, data.snapshot), 'png', undefined, undefined, args.size);
  });
  tool('project_export', 'Save an SVG, A4 PDF, or PNG of a project to the workspace. An omitted revision creates a new file.', {
    target, output: file, format: z.enum(['svg','pdf','png']), revision: rev.optional(),
    area: rect.optional(), simulation: z.boolean().optional(), size: dimensions.optional(),
  }, async args => {
    const data = args.simulation ? await simulationView(args.target) : await readProject(args.target);
    return renderResult(schematic(data.project, args.area, data.snapshot, !args.simulation && args.format !== 'png'),
      args.format, args.output, args.revision, args.size);
  }, true, true);
  tool('symbol_render', 'Preview a custom symbol and its terminals as a PNG, or save a PNG or SVG to the workspace.', {
    path: file, output: file.optional(), format: z.enum(['svg','png']).optional(), revision: rev.optional(), size: dimensions.optional(),
  }, async args => {
    const data = await workspace.read(args.path, ['.piwire-symbol']);
    const format = args.format ?? 'png';
    if (format === 'svg' && !args.output) throw Error('Choose a destination for SVG export');
    return renderResult(symbolPreview(C.readSymbol(parses(data.text))), format, args.output, args.revision, args.size);
  }, true, true);

  async function simulationView(input) {
    if (input.document) return live.request(input.document, 'simulation_view');
    return serial(async () => {
      const run = running.get(input.path);
      if (!run?.snapshot?.nodes) throw Error('Start a simulation before requesting its visual state');
      return {project: run.project, snapshot: run.snapshot};
    });
  }
  const statusTarget = {target};
  tool('simulation_runtime', 'Check the bundled GPIO and ngspice runtime.', {}, () => python.request('status'));
  const traceOptions=z.object({duration:z.number().finite().min(1e-9).max(1000).optional(),samples:z.number().int().min(2).max(2001).optional(),initial:z.boolean().optional(),parts:z.array(id).min(1).max(8).optional(),switches:z.record(z.string(),z.boolean()).optional()}).strict();
  const busRequest=z.object({protocol:z.enum(['i2c','spi','uart']),operation:z.enum(['init','transfer','available','purge']).optional(),bus:z.number().int().min(0).max(1).optional(),device:z.number().int().min(0).max(1).optional(),address:z.number().int().min(8).max(119).optional(),write:z.array(z.number().int().min(0).max(255)).max(2048).optional(),read:z.number().int().min(0).max(2048).optional(),mode:z.number().int().min(0).max(3).optional(),speed:z.number().finite().min(1).max(50000000).optional()}).strict();
  tool('simulation_bus','Execute a functional I2C/SPI/UART transaction against a powered and correctly wired module in an active DC/Python session. This does not emulate serial bit timing.',{...statusTarget,request:busRequest},args=>serial(async()=>{
    if(args.target.document)return live.request(args.target.document,'simulation_bus',args.request);
    const run=running.get(args.target.path);if(!run)throw Error('Start a live simulation first');
    const result=await run.host.request('bus',args.request);run.snapshot=await run.host.request('poll');return {result,revision:run.revision};
  }),true,true);
  tool('simulation_input','Change a whitelisted environment input in the active DC/Python run only; the saved project is unchanged. Sensor conversion intervals still apply.',{...statusTarget,part:id,parameter:z.enum(['position','temperature','illuminance','outputVoltage']),value:z.number().finite()},args=>serial(async()=>{
    const request={part:args.part,parameter:args.parameter,value:args.value};
    if(args.target.document)return live.request(args.target.document,'simulation_input',request);
    const run=running.get(args.target.path);if(!run)throw Error('Start a live simulation first');
    run.snapshot=await run.host.request('input',request);return {...run.snapshot,revision:run.revision};
  }),true,true);
  tool('simulation_trace_csv','Return full-precision sampled measurements as CSV with SI units, component names and IDs. Requires a calculated native time-domain trace.',statusTarget,args=>serial(async()=>{
    if(args.target.document)return live.request(args.target.document,'simulation_trace_csv');
    const run=running.get(args.target.path);if(!run?.trace)throw Error('Calculate a time-domain run first');
    return {csv:TraceData.csv(run.trace),revision:run.revision};
  }));
  tool('simulation_transient','Calculate a finite native ngspice time-domain trace without executing Python. Explicit initial values are used by default. Choose 1–8 measured parts and inspect any sample with simulation_trace_point.',{...statusTarget,revision:rev,options:traceOptions.optional()},args=>serial(async()=>{
    if(args.target.document)return live.request(args.target.document,'simulation_transient',{revision:args.revision,options:args.options});
    const data=await readProject(args.target);if(data.revision!==args.revision)throw conflict();
    const previous=running.get(data.path);
    if(!previous&&running.size>=8)throw Error('Stop one of the simulations before starting another');
    const host=previous?.host??new PythonHost(workspace.root);running.delete(data.path);
    try{
      const snapshot=await host.request('transient',{circuit:Topology.compile(data.project),options:args.options??data.project.simulation?.traceOptions??{}});
      running.set(data.path,{host,snapshot,trace:snapshot.trace,project:data.project,revision:data.revision});return {...snapshot,revision:data.revision};
    }catch(error){await host.close();throw error;}
  }),true,true);
  tool('simulation_start', 'Explicitly run the selected project in DC-only or Python mode. In Python mode use embedded code, or a .py file in the workspace.', {
    ...statusTarget, revision: rev, mode: z.enum(['dc','python']), program: file.optional(),
  }, args => serial(async () => {
    if (args.mode === 'dc' && args.program) throw Error('Choose Python mode to execute a Python file');
    const text = args.program ? (await workspace.read(args.program, ['.py'])).text : undefined;
    if (closing) throw Error('PiWire is disconnecting');
    if (args.target.document) {
      const request = live.request(args.target.document, 'simulation_start', {
        revision: args.revision, dc: args.mode === 'dc', code: text, workspace: workspace.root,
      });
      live.runs.set(args.target.document, request);
      return request;
    }
    const data = await readProject(args.target);
    if (data.revision !== args.revision) throw conflict();
    const circuit = Topology.compile(data.project);
    const program = args.mode === 'python' ? text ?? data.project.simulation?.code ?? '' : '';
    code.parse(program);
    const previous = running.get(data.path);
    if (!previous && running.size >= 8) throw Error('Stop one of the active simulations before starting another');
    const host = previous?.host ?? new PythonHost(workspace.root);
    running.delete(data.path);
    try {
      const snapshot = await host.request('start', {circuit, code: program, dc: args.mode === 'dc', workspace: workspace.root});
      if (closing) throw Error('PiWire is disconnecting');
      running.set(data.path, {host, snapshot, project: data.project, revision: data.revision});
      return {...snapshot, revision: data.revision};
    } catch (error) { await host.close(); throw error; }
  }), true, true);

  for (const [command, description, extra, writes] of [
    ['trace_point','Inspect all component readings and GPIO at a previously calculated time-domain sample.',{index:z.number().int().min(0).max(2000)},true],
    ['poll', 'Read the latest simulation measurements, GPIO, warnings, console and Python error state.', {}, false],
    ['switch', 'Set a simulated switch or button closed or open. For a momentary button, call again with closed=false to release it.', {part: id, closed: z.boolean()}, true],
    ['stop', 'Stop the simulation and reset its GPIO and switches.', {}, true],
    ['reset', 'Stop the simulation and clear displayed readings and console.', {}, true],
  ]) tool('simulation_' + command, description, {...statusTarget, ...extra}, args => serial(async () => {
    if (args.target.document) return live.request(args.target.document, 'simulation_' + command, args);
    const run = running.get(args.target.path);
    if (!run) {
      if (['switch','trace_point'].includes(command)) throw Error('Start the simulation first');
      return idle();
    }
    const snapshot = await run.host.request(command, command === 'switch' ? {part: args.part, closed: args.closed} : command==='trace_point'?{index:args.index}:{});
    run.snapshot = snapshot;
    if (command === 'reset' || command === 'stop') {
      running.delete(args.target.path);
      await run.host.close();
    }
    return {...snapshot, revision: run.revision};
  }), writes, writes);

  return {mcp, close};
}

async function main() {
  const {values} = parseArgs({options: {
    workspace: {type: 'string'}, help: {type: 'boolean'},
    'read-only': {type: 'boolean'}, 'no-python': {type: 'boolean'},
  }});
  if (values.help) {
    console.error('Usage: PiWire MCP server --workspace <absolute project directory> [--read-only] [--no-python]');
    return;
  }
  const workspace = new Workspace(await canonicalWorkspace(values.workspace));
  const live = new LiveEditor(workspace);
  const python = new PythonHost(workspace.root);
  const {version} = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
  const server = createServer(workspace, python, live, version, {readOnly: values['read-only'], noPython: values['no-python']});
  const transport = serveStdio(() => server.mcp, {onerror: err => console.error(err.message)});
  let done = false;
  const close = async () => {
    if (done) return;
    done = true;
    await Promise.allSettled([transport.close(), server.close()]);
    process.stdin.pause();
  };
  process.stdin.on('end', close);
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
