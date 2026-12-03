'use strict';

let mcpWorkspace = null;
let mcpShare = null;
let mcpBusy = false;
let mcpQueue = Promise.resolve();

function mcpControls() {
  $('mcpWorkspace').textContent = mcpWorkspace ?? '';
  $('mcpChoose').disabled = mcpBusy;
  $('mcpCopy').disabled = !mcpWorkspace || mcpBusy;
  $('mcpShare').disabled = !mcpWorkspace || mcpBusy;
  const label = mcpShare ? 'Live-Freigabe beenden' : 'Offenes Projekt freigeben';
  $('mcpShare').dataset.i18n = label;
  $('mcpShare').textContent = tr(label);
  $('mcpIndicator').hidden = !mcpShare;
}

function endMcpShare() {
  if (!mcpShare) return;
  const id = mcpShare.id;
  mcpShare = null;
  mcpControls();
  if (simulationRunOwner) simulationStop().catch(error => simulationLog(error.message + '\n'));
  native('mcpRevoke', {id}).catch(error => toast(error.message));
}
window.endMcpShare = endMcpShare;
$('mcpIndicator').onclick = endMcpShare;

$('mcpChoose').onclick = async () => {
  mcpBusy = true;
  mcpControls();
  try {
    const workspace = await native('mcpChoose');
    if (!workspace) return;
    if (workspace !== mcpWorkspace) endMcpShare();
    mcpWorkspace = workspace;
  } catch (error) { toast(error.message); }
  finally { mcpBusy = false; mcpControls(); }
};
$('mcpCopy').onclick = async () => {
  try {
    if (await native('mcpCopy', {client: $('mcpClient').value})) toast(tr('Konfiguration kopiert.'));
  } catch (error) { toast(error.message); }
};
$('mcpShare').onclick = async () => {
  if (mcpShare) { endMcpShare(); return; }
  mcpBusy = true;
  mcpControls();
  const project = doc;
  try {
    const id = await native('mcpShare');
    if (doc !== project) { await native('mcpRevoke', {id}); return; }
    mcpShare = {id, snapshot: '', edit: 0};
    toast(tr('Live-Freigabe aktiv'));
  } catch (error) { toast(error.message); }
  finally { mcpBusy = false; mcpControls(); }
};
window.piwireMcpEnded = id => {
  if (mcpShare?.id === id) endMcpShare();
};

function checkMcpRevision(share, expected) {
  if (share !== mcpShare) throw Error('Live document is no longer shared');
  const snapshot = JSON.stringify(doc);
  if (share.snapshot !== snapshot) {
    share.snapshot = snapshot;
    share.edit++;
  }
  const revision = String(share.edit);
  if (expected !== undefined && expected !== revision) throw Error('REVISION_CONFLICT: Read the current live revision and retry.');
  return revision;
}

function mcpSimulationState() {
  return {...(simulationState ?? {state: 'idle', gpio: [], warnings: [], measurements: [],
    switches: {}, errorLine: null}), console: $('simulationConsole').textContent};
}

async function editingAllowed(share, revision, topologyChange) {
  if (drag || tourPreview || document.querySelector('dialog[open]:not(#settingsDialog)')) throw Error('The editor is busy');
  checkMcpRevision(share, revision);
  if (topologyChange && simulationMode) {
    if (simulationBusy || simulationState?.state === 'running') throw Error('Stop the ongoing simulation before editing the schematic');
    await simulationSetMode(false);
    checkMcpRevision(share, revision);
  }
}

async function handleMcpRequest({id, action, data}) {
  const share = mcpShare;
  if (!share || share.id !== id) throw Error('Live document is no longer shared');
  if (preferences?.mcpAccess !== 'edit' && ['apply', 'history', 'save'].includes(action)) {
    throw Error('This live project is shared read-only');
  }
  if (action === 'simulation_start' && data.dc !== true && preferences?.mcpPython !== true) {
    throw Error('Python execution is disabled for this live share');
  }
  const revision = checkMcpRevision(share);
  switch (action) {
    case 'status':
      return {title: doc.title, revision, dirty: JSON.stringify(doc) !== saved, simulation: simulationState?.state ?? 'idle'};
    case 'read':
      return {project: doc, revision};
    case 'apply': {
      const topologyChange = data.operations.some(operation => !['set_title', 'set_program'].includes(operation.op));
      await editingAllowed(share, data.revision, topologyChange);
      const result = PiWireProjectEdit.apply(doc, data.operations);
      checkpoint();
      doc = result.project;
      selected = null;
      cancelWire();
      if (simulationMode) {
        $('simulationCode').value = doc.simulation?.code ?? '';
        simulationEditorStatus();
      }
      changed();
      inspect();
      return {revision: checkMcpRevision(share), added: result.added};
    }
    case 'history': {
      await editingAllowed(share, data.revision, true);
      if (data.direction === 'undo') undoAction();
      else redoAction();
      return {revision: checkMcpRevision(share)};
    }
    case 'save': {
      await editingAllowed(share, data.revision, false);
      if (!await save(false, {mcpId: id, ...(data.path ? {mcpPath: data.path} : {})})) throw Error('Save was cancelled');
      return {revision: checkMcpRevision(share), dirty: JSON.stringify(doc) !== saved};
    }
    case 'simulation_trace_csv': {
      if(!traceData)throw Error('Calculate a time-domain run first');
      return {csv:PiWireTrace.csv(traceData),revision};
    }
    case 'simulation_input': {
      const epoch=simulationEpoch,{part,parameter,value}=data,result=await simulationCall('input',{part,parameter,value});if(epoch===simulationEpoch)simulationResult(result);return mcpSimulationState();
    }
    case 'simulation_bus': {
      const result=await simulationCall('bus',data);simulationResult(await simulationCall('poll'));return {result};
    }
    case 'simulation_transient':
      await editingAllowed(share,data.revision,false);
      if(!simulationMode)await simulationSetMode(true);
      checkMcpRevision(share,data.revision);$('simulationExecution').value='transient';simulationLayout();
      await startTransient(data.options??doc.simulation?.traceOptions,data.session);
      if(share!==mcpShare){if(simulationRunOwner===data.session)await simulationStop();throw Error('Live document is no longer shared');}
      return {...mcpSimulationState(),revision};
    case 'simulation_trace_point': {
      const epoch=simulationEpoch;
      const result=await simulationCall('trace_point',{index:data.index});
      if(epoch===simulationEpoch){simulationResult(result);$('traceCursor').value=String(data.index);plotTransient();}
      return mcpSimulationState();
    }
    case 'simulation_start':
      await editingAllowed(share, data.revision, false);
      if (!simulationMode) await simulationSetMode(true);
      checkMcpRevision(share, data.revision);
      await startSimulation({code: data.code ?? doc.simulation?.code ?? '', dc: data.dc, workspace: data.workspace, owner: data.session});
      if (share !== mcpShare) {
        if (simulationRunOwner === data.session) await simulationStop();
        throw Error('Live document is no longer shared');
      }
      return {...mcpSimulationState(), revision};
    case 'simulation_poll':
      return mcpSimulationState();
    case 'simulation_view':
      if (!simulationProject || !simulationState?.nodes) throw Error('Start a simulation before requesting its visual state');
      return {project: simulationProject, snapshot: mcpSimulationState()};
    case 'simulation_switch':
      await simulationSwitch(data.part, data.closed);
      return mcpSimulationState();
    case 'simulation_stop':
      await simulationStop();
      return mcpSimulationState();
    case 'simulation_reset':
      return resetSimulation();
    case 'release_run':
      if (simulationRunOwner === data.session) await simulationStop();
      return {released: true};
    default:
      throw Error('Unknown editor action');
  }
}

window.piwireMcpRequest = message => {
  const next = mcpQueue.then(() => handleMcpRequest(message)).then(
    result => ({result}), error => ({error: error.message}),
  );
  mcpQueue = next;
  return next;
};
