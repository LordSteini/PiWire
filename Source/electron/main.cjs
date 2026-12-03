const {app,BrowserWindow,ipcMain,dialog,Menu,clipboard,nativeTheme}=require('electron');const fs=require('node:fs/promises'),path=require('node:path');let win,file=null,pendingFile=null,allowClose=false;
const updates = require('./updates.cjs');
const simulation = new (require('./simulation.cjs').SimulationHost)();
const {preferences} = require('./preferences.cjs');
const {EditorConnection, revision, desktopTools, node: bundledNode} = require('./mcp.cjs');
const editorConnection = new EditorConnection();
let mcpWorkspace = null;
let fileRevision = null;
let pendingRevision = null;
let activeLanguage = 'en';
const label = (de, en) => activeLanguage === 'de' ? de : en;
const safeName=s=>String(s||label('Schaltplan', 'Schematic')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,150);
let reportedFailure = false;
const sessionPath = name => path.join(app.getPath('userData'), name);
async function writeSession(name, text) {
  const destination = sessionPath(name);
  if (text === null) {
    await fs.rm(destination, {force:true});
    return;
  }
  await fs.mkdir(path.dirname(destination), {recursive:true});
  const temporary = destination + '.' + process.pid + '.tmp';
  await fs.writeFile(temporary, text, {mode:0o600});
  await fs.rename(temporary, destination);
}
async function rememberProject(location) {
  if (path.extname(location).toLowerCase() !== '.piwire') return;
  try { await writeSession('last-project.txt', location); }
  catch (error) { console.error(error.message); }
}
async function readProjectBytes(location) {
  if ((await fs.stat(location)).size > 10_000_000) throw Error(label('Datei zu groß.', 'File is too large.'));
  const bytes = await fs.readFile(location);
  if (bytes.length > 10_000_000) throw Error(label('Datei zu groß.', 'File is too large.'));
  return {bytes, text: new TextDecoder('utf-8', {fatal:true}).decode(bytes)};
}
async function stageProject(location) {
  const {bytes, text} = await readProjectBytes(location);
  pendingFile = location;
  pendingRevision = revision(bytes);
  return {text};
}
function reportFailure(title, details) {
  if (reportedFailure) return;
  reportedFailure = true;
  console.error(title, details);
  dialog.showErrorBox(title, details);
  app.exit(1);
}

function buildMenus() {
  const settings = preferences();
  activeLanguage = settings.language === 'system' ? settings.systemLanguage : settings.language;
  win.setTitle('PiWire — ' + label('Schaltplanstudio', 'Schematic Editor'));
  const entry = (de, en, id, accelerator) => ({
    label: label(de, en),
    accelerator,
    click: () => win.webContents.executeJavaScript(`window.menuAction(${JSON.stringify(id)})`).catch(console.error),
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: label('Datei', 'File'),
      submenu: [
        entry('Neu', 'New', 'new', 'Ctrl+N'),
        entry('Öffnen …', 'Open…', 'open', 'Ctrl+O'),
        {type: 'separator'},
        entry('Speichern', 'Save', 'save', 'Ctrl+S'),
        entry('Speichern unter …', 'Save As…', 'saveAs', 'Ctrl+Shift+S'),
        {type: 'separator'},
        entry('Projekt umbenennen …', 'Rename Project…', 'renameProject'),
        {label: label('Exportieren', 'Export'), submenu: [
          entry('PDF …', 'PDF…', 'exportPDF'),
          entry('SVG …', 'SVG…', 'exportSVG'),
        ]},
        {type: 'separator'},
        entry('Einstellungen …', 'Settings…', 'settings', 'Ctrl+,'),
        {label: label('Beenden', 'Quit'), click: () => win.close()},
      ],
    },
    {
      label: label('Bearbeiten', 'Edit'),
      submenu: [
        entry('Rückgängig', 'Undo', 'undo', 'Ctrl+Z'),
        entry('Wiederholen', 'Redo', 'redo', 'Ctrl+Shift+Z'),
        entry('Duplizieren', 'Duplicate', 'duplicate', 'Ctrl+D'),
        entry('Auswahl umbenennen …', 'Rename Selection…', 'renameSelection', 'F2'),
        {type: 'separator'},
        {role: 'cut', label: label('Ausschneiden', 'Cut')},
        {
          label: label('Kopieren', 'Copy'), accelerator: 'Ctrl+C',
          click: async () => { if (!await win.webContents.executeJavaScript("window.componentClipboard('copyComponent')")) win.webContents.copy(); },
        },
        {
          label: label('Einfügen', 'Paste'), accelerator: 'Ctrl+V',
          click: async () => { if (!await win.webContents.executeJavaScript("window.componentClipboard('pasteComponent')")) win.webContents.paste(); },
        },
        {role: 'selectAll', label: label('Alles auswählen', 'Select All')},
      ],
    },
    {
      label: label('Ansicht', 'View'),
      submenu: [
        entry('Bauteile ein-/ausblenden', 'Toggle Components', 'toggleParts'),
        entry('Eigenschaften ein-/ausblenden', 'Toggle Properties', 'toggleInspector'),
        {type: 'separator'},
        entry('Einpassen', 'Fit to View', 'fit'),
        entry('Vergrößern', 'Zoom In', 'zoomIn'),
        entry('Verkleinern', 'Zoom Out', 'zoomOut'),
      ],
    },
    {label: label('Hilfe', 'Help'), submenu: [entry('PiWire-Hilfe', 'PiWire Help', 'help')]},
  ]));
}

app.whenReady().then(async () => {
  if(await updates.resumeOnLaunch()){app.exit(0);return;}
  nativeTheme.themeSource = preferences().appearance;
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    title: 'PiWire',
    icon:path.join(__dirname,'AppIcon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#192427' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_a, _b, callback) => callback(false));
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    reportFailure(label('PiWire konnte nicht starten', 'PiWire could not start'), preloadPath + '\n' + error);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    reportFailure(label('PiWire-Fenster wurde beendet', 'The PiWire window closed unexpectedly'), details.reason + ' (' + details.exitCode + ')');
  });
  win.on('close',e=>{if(!allowClose){e.preventDefault();win.webContents.executeJavaScript('window.requestClose()').catch(console.error)}});
  buildMenus();
  await win.loadFile(path.join(__dirname, 'web', 'index.html'));
}).catch(error => {
  reportFailure(label('PiWire konnte nicht starten', 'PiWire could not start'), String(error));
});
app.on('before-quit',()=>{editorConnection.revoke();simulation.close();});
app.on('window-all-closed',()=>app.quit());
ipcMain.handle('piwire',async(event,action,data={})=>{if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)throw Error(label('Ungültiger Aufruf.', 'Invalid request.'));switch(action){
case 'mcpChoose': {
  const result = await dialog.showOpenDialog(win, {properties:['openDirectory']});
  if (result.canceled) return null;
  const workspace = await fs.realpath(result.filePaths[0]);
  if (workspace !== mcpWorkspace) editorConnection.revoke();
  mcpWorkspace = workspace;
  return workspace;
}
case 'mcpCopy': {
  if (!mcpWorkspace) return false;
  const {connectionConfig} = await desktopTools();
  const settings = preferences();
  clipboard.writeText(connectionConfig(mcpWorkspace, data.client, bundledNode, undefined,
    {access: settings.mcpAccess, python: settings.mcpPython}));
  return true;
}
case 'mcpShare': {
  if (!mcpWorkspace) throw Error(label('Wähle einen Projektordner.', 'Choose a project folder.'));
  return editorConnection.share(mcpWorkspace, file,
    message => win.webContents.executeJavaScript(`window.piwireMcpRequest(${JSON.stringify(message)})`),
    id => {
      if (!win.isDestroyed()) win.webContents.executeJavaScript(`window.piwireMcpEnded(${JSON.stringify(id)})`).catch(console.error);
    });
}
case 'mcpRevoke': editorConnection.revoke(data.id); return true;
case 'openPython': {
  const source = await dialog.showOpenDialog(win,{filters:[{name:'Python',extensions:['py']}],properties:['openFile']});
  if(source.canceled)return null;
  const location=source.filePaths[0];
  if((await fs.stat(location)).size>200000)throw Error(label('Pythondatei zu groß (max. 200 KB).','Python file is too large (max. 200 KB).'));
  return {text:await fs.readFile(location,'utf8'),name:path.basename(location)};
}
case 'saveTraceCSV': {
  if(typeof data.text!=='string'||Buffer.byteLength(data.text)>8_000_000)throw Error('Invalid trace export');
  const target=await dialog.showSaveDialog(win,{defaultPath:safeName(data.name||'measurements')+'.csv',filters:[{name:'CSV',extensions:['csv']}]});
  if(target.canceled)return false;
  const temporary=target.filePath+'.tmp-'+process.pid;
  await fs.writeFile(temporary,data.text,'utf8');await fs.rename(temporary,target.filePath);return true;
}
case 'savePython': {
  if(typeof data.text!=='string'||Buffer.byteLength(data.text)>200000)throw Error('Invalid Python program');
  const target=await dialog.showSaveDialog(win,{defaultPath:safeName(data.name||'program')+'.py',filters:[{name:'Python',extensions:['py']}]});
  if(target.canceled)return false;
  const temporary=target.filePath+'.tmp-'+process.pid;
  await fs.writeFile(temporary,data.text,'utf8');await fs.rename(temporary,target.filePath);return true;
}
case 'simulation': {
  if (!['status','start','stop','poll','switch','reset','transient','trace_point','bus','input'].includes(data.action)) throw Error('Invalid simulation action');
  return simulation.request(data.action, data.payload || {});
}
case 'copyComponent': {
  if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > 100_000) return false;
  clipboard.writeBuffer('de.piwire.component', Buffer.from(data.text));
  return true;
}
case 'pasteComponent': {
  const value = clipboard.readBuffer('de.piwire.component');
  return value.length && value.length <= 100_000 ? value.toString() : null;
}
case 'symbolLibrary': {
  const library = path.join(app.getPath('userData'), 'symbols.json');
  if (typeof data.text === 'string' && Buffer.byteLength(data.text) <= 2_000_000) {
    await fs.mkdir(path.dirname(library), {recursive:true});
    const temporary = library + '.tmp';
    await fs.writeFile(temporary, data.text);
    await fs.rename(temporary, library);
  }
  try { return await fs.readFile(library, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return '[]'; }
}
case 'saveSymbol': {
  if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > 100_000) return false;
  const target = await dialog.showSaveDialog(win, {
    defaultPath: safeName(data.name) + '.piwire-symbol',
    filters: [{name: 'PiWire Symbol', extensions: ['piwire-symbol']}],
  });
  if (target.canceled) return false;
  await fs.writeFile(target.filePath, data.text);
  return true;
}
case 'openSymbol': {
  const source = await dialog.showOpenDialog(win, {
    filters: [{name: 'PiWire Symbol', extensions: ['piwire-symbol', 'json']}], properties: ['openFile'],
  });
  if (source.canceled) return null;
  const file = source.filePaths[0];
  if ((await fs.stat(file)).size > 100_000) throw Error(label('Datei zu groß.', 'File is too large.'));
  return {text: await fs.readFile(file, 'utf8')};
}
case 'preferences': {
  const settings = preferences(data);
  if (data.language) buildMenus();
  if (['system', 'light', 'dark'].includes(data.appearance)) nativeTheme.themeSource = settings.appearance;
  return settings;
}
case 'checkUpdate': return updates.check();
case 'downloadUpdate': return updates.fetchAsset(data.asset, data.tag);
case 'showUpdate': return updates.showAsset();
case 'confirmUpdate': return updates.confirm();
case 'updateProject': {
  try {const source=JSON.parse(await fs.readFile(sessionPath('update-project.json'),'utf8'));await fs.rm(sessionPath('update-project.json'),{force:true});
    if(source.path){try{return await stageProject(source.path);}catch{}}
    return typeof source.text==='string'?{text:source.text}:null;
  }catch{return null;}
}
case 'updateStatus': {const state=await updates.status();return {phase:state.phase,version:state.version,error:state.error,downloaded:state.downloaded,total:state.total};}
case 'restartUpdate': {
  if(data.resume!==null&&(typeof data.resume!=='string'||Buffer.byteLength(data.resume)>10_000_000))throw Error('Invalid restart project');
  await writeSession('update-project.json',JSON.stringify({path:file,text:data.resume}));
  await updates.arm(true);allowClose=true;win.close();return true;}

case 'dirty':
  if (process.platform === 'darwin') win.setDocumentEdited(!!data.dirty);
  return true;
case 'recoveryRead':
  try { return (await readProjectBytes(sessionPath('recovery.piwire'))).text; }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
case 'recoveryWrite':
  if (data.text !== null && (typeof data.text !== 'string' || Buffer.byteLength(data.text) > 10_000_000)) {
    throw Error('Invalid recovery snapshot');
  }
  await writeSession('recovery.piwire', data.text);
  return true;
case 'openLast': {
  if (file || preferences().startupProject !== 'last') return null;
  let location;
  try { location = await fs.readFile(sessionPath('last-project.txt'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  return stageProject(location);
}
case 'reset':
  editorConnection.revoke(); file = null; fileRevision = null; return true;
case 'opened':
  editorConnection.revoke(); file = pendingFile; fileRevision = pendingRevision;
  pendingFile = null; pendingRevision = null;
  if (file) await rememberProject(file);
  return true;
case 'open': {
  const result = await dialog.showOpenDialog(win, {filters:[{name:label('PiWire-Projekt', 'PiWire project'),
    extensions:['piwire','json']}], properties:['openFile']});
  if (result.canceled) return null;
  return stageProject(result.filePaths[0]);
}
case 'save': {
  if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > 10_000_000) throw Error(label('Ungültiges Projekt.', 'Invalid project.'));
  const {saveDesktopProject, saveNewInWorkspace} = await desktopTools();
  if (data.mcpId) {
    if (editorConnection.id !== data.mcpId) throw Error('Live document is no longer shared');
    if (typeof data.mcpPath === 'string') {
      const saved = await saveNewInWorkspace(mcpWorkspace, data.mcpPath, data.text);
      file = saved.file; fileRevision = saved.revision;
      await rememberProject(file);
      return true;
    }
    if (!file) throw Error('Choose a workspace-relative .piwire path to save an untitled project');
  }
  let destination = file;
  let expected = fileRevision;
  if (!destination || data.as) {
    const result = await dialog.showSaveDialog(win, {defaultPath:safeName(data.name)+'.piwire',
      filters:[{name:label('PiWire-Projekt', 'PiWire project'),extensions:['piwire']}]});
    if (result.canceled) return false;
    destination = result.filePath;
    if (destination !== file) {
      try {
        if ((await fs.stat(destination)).size > 10_000_000) throw Error(label('Datei zu groß.', 'File is too large.'));
        expected = revision(await fs.readFile(destination));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        expected = null;
      }
    }
  }
  const next = await saveDesktopProject(destination, data.text, expected);
  if (destination !== file) editorConnection.revoke();
  fileRevision = next; file = destination;
  await rememberProject(file);
  return true;
}
case'confirm':{let r=await dialog.showMessageBox(win,{type:'question',message:String(data.message||label('Fortfahren?', 'Continue?')),detail:String(data.detail||''),buttons:[label('Fortfahren', 'Continue'),label('Abbrechen', 'Cancel')],cancelId:1,defaultId:1});return r.response===0;}
case'unsaved':{let r=await dialog.showMessageBox(win,{type:'question',message:label('Änderungen speichern?', 'Save changes?'),detail:label('Dieses Projekt enthält ungespeicherte Änderungen.', 'This project has unsaved changes.'),buttons:[label('Speichern', 'Save'),label('Abbrechen', 'Cancel'),label('Verwerfen', 'Discard')],cancelId:1,defaultId:0});return['save','cancel','discard'][r.response];}
case'close':await updates.arm(false);allowClose=true;win.close();return true;
case'export':{if(!['svg','pdf'].includes(data.type)||typeof data.svg!=='string'||data.svg.length>20_000_000)throw Error(label('Ungültiger Export.', 'Invalid export.'));let r=await dialog.showSaveDialog(win,{defaultPath:safeName(data.title)+'.'+data.type,filters:[{name:data.type.toUpperCase(),extensions:[data.type]}]});if(r.canceled)return false;if(data.type==='svg'){await fs.writeFile(r.filePath,data.svg);return true;}let print=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});try{let html=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>@page{size:A4;margin:0}html,body{margin:0;width:210mm;height:297mm;background:white}body{display:flex;align-items:center;justify-content:center}svg{width:190mm;height:277mm}</style>${data.svg}`;await print.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));let pdf=await print.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true,margins:{top:0,bottom:0,left:0,right:0}});await fs.writeFile(r.filePath,pdf);return true;}finally{print.destroy();}}
default:throw Error(label('Unbekannte Aktion.', 'Unknown action.'));}});

