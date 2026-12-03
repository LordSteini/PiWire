'use strict';

const packages = {
  mac: ['macOS-universal.dmg', 'macOS-universal.zip'],
  windows: ['Windows-x64-Setup.exe', 'Windows-x64.msi', 'Windows-x64.zip'],
  linux: ['Linux-x64.deb', 'Linux-x64.AppImage', 'Linux-x64.tar.gz'],
};

function parseVersion(input) {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(input ?? '');
  if (!match) throw new Error('Invalid version');
  const version = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
  if (!version.every(Number.isSafeInteger)) throw new Error('Invalid version');
  return version;
}

function newerVersion(current, release) {
  const installed = parseVersion(current);
  const available = parseVersion(release);
  for (const [index, part] of available.entries()) {
    if (part !== installed[index]) return part > installed[index];
  }
  return false;
}

function findPackage(release, platform, format) {
  const suffixes=platform==='linux'&&format==='appimage'?['Linux-x64.AppImage',...packages.linux]:packages[platform]??[];
  for (const suffix of suffixes) {
    const name = 'PiWire-' + parseVersion(release.tag_name).join('.') + '-' + suffix;
    const asset = release.assets.find(item => item.name === name);
    if (asset) return asset.name;
  }
  // Older Mac releases used 2.0 in the asset name even when the release tag was 2.0.1.
  if (platform === 'mac' && release.tag_name === 'v2.0.1' &&
      release.assets.some(item => item.name === 'PiWire-2.0-macOS-universal.zip')) {
    return 'PiWire-2.0-macOS-universal.zip';
  }
  return null;
}

function latestCompatibleRelease(releases, platform, format) {
  let latest = null;
  for (const release of releases) {
    try {
      const asset = findPackage(release, platform, format);
      if (asset && (!latest || newerVersion(latest.tag_name, release.tag_name))) {
        latest = {tag_name: release.tag_name, asset};
      }
    } catch { continue; }
  }
  return latest;
}

let preferences;
let preferenceWrite = Promise.resolve();
let releaseCheck;
let manualCheckCount = 0;
let manualChecking = false;
let manualStatus = [];
let manualRelease = null;
let updateState={phase:'idle'},updatePoll=null,updateDismissed=false;
let startupProject = typeof doc === 'undefined' ? null : doc;

function renderManualStatus() {
  $('manualUpdateStatus').textContent = manualStatus.length ? tr(...manualStatus) : '';
  $('checkUpdateNow').disabled = manualChecking;
  const ready=updateState.phase==='ready';
  $('manualUpdateDownload').hidden = !manualRelease&&!ready;
  $('manualUpdateDownload').textContent=tr(ready?'Restart now':'Herunterladen');
  $('manualUpdateDownload').disabled=['downloading','preparing','applying'].includes(updateState.phase);
}

const settingsChoices = [
  ['updateSetting', 'autoUpdates', true],
  ['startupSetting', 'startupProject', 'blank'],
  ['recoverySetting', 'recoverProjects', true],
  ['defaultWireColorSetting', 'defaultWireColor', '#23323b'],
  ['pythonFontSetting', 'pythonEditorSize', 12],
  ['pythonWrapSetting', 'pythonWrap', false],
  ['mcpAccessSetting', 'mcpAccess', 'read'],
  ['mcpPythonSetting', 'mcpPython', false],
];

function applyPreferredAppearance() {
  const appearance = preferences?.appearance;
  const dark = appearance === 'dark' || appearance === 'system' && systemAppearance.matches;
  setEditorAppearance(dark ? 'dark' : 'light');
}

function renderSettings() {
  $('languageSetting').value = preferences.language;
  $('accentColorSetting').value=preferences.accentColor||'#087f70';
  const gridStyle = ['dots', 'tiles', 'none'].includes(preferences.gridStyle)
    ? preferences.gridStyle : preferences.showGrid === false ? 'none' : 'dots';
  const appearance = ['system', 'dark'].includes(preferences.appearance) ? preferences.appearance : 'light';
  document.querySelector(`input[name="gridStyle"][value="${gridStyle}"]`).checked = true;
  document.querySelector(`input[name="appearance"][value="${appearance}"]`).checked = true;
  for (const [id, key, fallback] of settingsChoices) {
    const control = $(id);
    const value = preferences[key] ?? fallback;
    if (control.type === 'checkbox') control.checked = value;
    else control.value = String(value);
  }
  $('updateSetting').checked = preferences.autoUpdates && !preferences.ignoreUpdates;
  $('readingsSetting').value = simulationReadingsMode();
  const fontSize = [12, 14, 16].includes(preferences.pythonEditorSize) ? preferences.pythonEditorSize : 12;
  $('pythonFontSetting').value = String(fontSize);
  $('appVersion').textContent = preferences.version;
  $('canvasGrid').toggleAttribute('hidden', gridStyle === 'none');
  $('canvasGrid').setAttribute('fill', gridStyle === 'tiles' ? 'url(#gridTiles)' : 'url(#gridDots)');
  applyPreferredAppearance();
  $('simulationPane').style.setProperty('--python-editor-size', fontSize + 'px');
  setPythonWrap(preferences.pythonWrap === true);
  renderManualStatus();
}

function applyLanguage() {
  localizeEditor(preferences.language === 'system' ? preferences.systemLanguage : preferences.language);
  if (startupProject === doc && JSON.stringify(doc) === saved && !undo.length && !redo.length) {
    doc = C.blankProject();
    startupProject = doc;
    saved = JSON.stringify(doc);
    selected = null;
  }
  palette();
  changed();
  inspect();
  renderSettings();
  if(typeof simulationMode!=='undefined'&&simulationMode){simulationVisuals=null;simulationGPIOState=null;simulationResult({...simulationState,console:''});}
}

function setPreferences(changes) {
  const write = preferenceWrite.then(async () => {
    preferences = await native('preferences', changes);
    return preferences;
  });
  preferenceWrite = write.catch(() => {});
  return write;
}

function openSettings() {
  if (!preferences) return;
  renderSettings();
  const dialog = $('settingsDialog');
  if (!dialog.open) {
    dialog.showModal();
    $('settingsHeading').focus();
  }
}

const systemAppearance = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

if (typeof module !== 'undefined') module.exports = {parseVersion, newerVersion, findPackage, latestCompatibleRelease};

if (typeof document !== 'undefined') {
  $('accentColorSetting').onchange=async()=>{try{await setPreferences({accentColor:$('accentColorSetting').value});renderSettings();}catch(error){toast(error.message);}};
  $('resetAccent').onclick=async()=>{try{await setPreferences({accentColor:''});renderSettings();}catch(error){toast(error.message);}};
  $('languageSetting').onchange = async () => {
    try {
      await setPreferences({language: $('languageSetting').value});
      applyLanguage();
    } catch (error) {
      toast(error.message);
      renderSettings();
    }
  };
  for (const control of document.querySelectorAll('#settingsDialog input[type="radio"]')) {
    control.onchange = async () => {
      try {
        await setPreferences({[control.name]: control.value});
      } catch (error) {
        toast(error.message);
      }
      renderSettings();
    };
  }
  for (const [id, key] of [...settingsChoices, ['readingsSetting', 'simulationReadings']]) {
    $(id).onchange = async event => {
      const control = event.currentTarget;
      const value = control.type === 'checkbox' ? control.checked :
        key === 'pythonEditorSize' ? Number(control.value) : control.value;
      const changes = {[key]: value};
      if (key === 'autoUpdates' && value) changes.updateFailures = 0;
      try {
        await setPreferences(changes);
        if (key === 'mcpAccess' || key === 'mcpPython') window.endMcpShare?.();
        if (key === 'recoverProjects') scheduleRecovery();
        if (key === 'simulationReadings') render(false);
      } catch (error) {
        toast(error.message);
      }
      renderSettings();
    };
  }
  const pages = [...document.querySelectorAll('[data-settings-page]')];
  for (const button of pages) button.onclick = () => {
    for (const option of pages) option.setAttribute('aria-pressed', String(option === button));
    for (const panel of document.querySelectorAll('[data-settings-panel]')) {
      panel.hidden = panel.dataset.settingsPanel !== button.dataset.settingsPage;
    }
    $('settingsDialog').querySelector('.settings-content').scrollTop = 0;
  };
  systemAppearance.addEventListener('change', applyPreferredAppearance);
  $('checkUpdateNow').onclick = checkManually;
  $('manualUpdateDownload').onclick = () => {
    if(updateState.phase==='ready'){$('settingsDialog').close();restartForUpdate();return;}
    if (!manualRelease) return;
    $('settingsDialog').close();
    downloadUpdate(manualRelease);
  };
  $('closeSettings').onclick = () => $('settingsDialog').close();
  $('updateDialog').addEventListener('cancel', event => event.preventDefault());

  native('preferences').then(async initial => {
    preferences = initial;
    restorePanelLayout(initial);
    applyLanguage();
    await restoreStartupProject();
    await native('confirmUpdate').catch(()=>{});
    if (!initial.tourSeen && startupProject === doc && !undo.length && JSON.stringify(doc) === saved) {
      startTour(true);
      try { await setPreferences({tourSeen:true}); } catch {}
    }
    pollUpdate();
    await checkForUpdate();
  }).catch(() => {});
}

function updatePrompt(title, details, buttons, shouldShow = () => true) {
  if (!shouldShow()) return;
  if (tourPreview) {
    document.addEventListener('piwire-tour-finished', () => updatePrompt(title, details, buttons, shouldShow), {once:true});
    return;
  }
  const dialog = $('updateDialog');
  $('updateHeading').textContent = tr(title);
  $('updateDetails').textContent = details;
  $('updateActions').replaceChildren(...buttons.map(([label, action, primary]) => {
    const button = document.createElement('button');
    button.textContent = tr(label);
    if (primary) button.className = 'primary';
    button.onclick = async () => {
      for (const control of $('updateActions').children) control.disabled = true;
      try {
        await action();
      } catch (error) {
        toast(error.message);
      } finally {
        for (const control of $('updateActions').children) control.disabled = false;
      }
    };
    return button;
  }));
  if (dialog.open) return;
  const other = document.querySelector('dialog[open]');
  if (other) {
    other.addEventListener('close', () => {
      if (!dialog.open && shouldShow()) dialog.showModal();
    }, {once: true});
  } else {
    dialog.showModal();
  }
}

function closeUpdatePrompt() {
  $('updateDialog').close();
}

async function checkForUpdate() {
  const manualChecks = manualCheckCount;
  const automaticEnabled = () => preferences.autoUpdates && !preferences.ignoreUpdates;
  const shouldShow = () => automaticEnabled() && manualChecks === manualCheckCount;
  if (!automaticEnabled()) return;
  let release, isNew;
  try {
    release = await requestLatestRelease();
    isNew = release && newerVersion(preferences.version, release.tag_name);
  } catch {
    if (!automaticEnabled()) return;
    const count = Math.min(5, preferences.updateFailures + 1);
    await setPreferences({updateFailures: count});
    if (count === 5) {
      updatePrompt('PiWire konnte nicht nach Updates suchen',
        tr('Die Suche ist bei fünf App-Starts in Folge fehlgeschlagen.'), [
          ['Automatische Suche ausschalten', async () => {
            await setPreferences({ignoreUpdates: true});
            closeUpdatePrompt();
          }],
          ['OK', async () => {
            await setPreferences({updateFailures: 0});
            closeUpdatePrompt();
          }, true],
        ], shouldShow);
    }
    return;
  }
  if (preferences.updateFailures) await setPreferences({updateFailures: 0});
  if (!shouldShow() || !isNew) return;
  const version = parseVersion(release.tag_name).join('.');
  if (version === preferences.skippedVersion) return;
  offerUpdate(release, version, shouldShow);
}

function requestLatestRelease() {
  if (!releaseCheck) {
    releaseCheck = native('checkUpdate')
      .then(releases => latestCompatibleRelease(releases, preferences.platform, preferences.packageFormat))
      .finally(() => { releaseCheck = null; });
  }
  return releaseCheck;
}

async function checkManually() {
  if (manualChecking) return;
  manualCheckCount++;
  manualChecking = true;
  manualRelease = null;
  manualStatus = ['Suche nach neuer Version …'];
  renderManualStatus();
  try {
    const release = await requestLatestRelease();
    if (!release) {
      manualStatus = ['Keine veröffentlichte Version für diese Plattform gefunden.'];
    } else if (newerVersion(preferences.version, release.tag_name)) {
      manualRelease = release;
      manualStatus = ['PiWire {0} ist verfügbar', parseVersion(release.tag_name).join('.')];
    } else {
      manualStatus = ['PiWire ist auf dem neuesten Stand.'];
    }
  } catch {
    manualStatus = ['Die Suche ist fehlgeschlagen. Versuche es erneut.'];
  } finally {
    manualChecking = false;
    renderManualStatus();
  }
}

function offerUpdate(release, version, shouldShow) {
  updatePrompt(tr('PiWire {0} ist verfügbar', version), tr('Installierte Version: {0}', preferences.version), [
      ['Version überspringen', async () => {
        await setPreferences({skippedVersion: version});
        closeUpdatePrompt();
      }],
      ['Update', () => downloadUpdate(release), true],
    ], shouldShow);
}

async function downloadUpdate(release) {
  closeUpdatePrompt();updateDismissed=false;updateState={phase:'downloading'};paintUpdate();
  clearTimeout(updatePoll);
  const task=native('downloadUpdate',{tag:release.tag_name,asset:release.asset});
  updatePoll=setTimeout(pollUpdate,150);
  try { await task; }
  catch(error){updateState={phase:'failed',error:error.message};paintUpdate();}
  await pollUpdate();
}
function paintUpdate(){
  const phase=updateState.phase,busy=['downloading','preparing','applying'].includes(phase),ready=phase==='ready';
  $('updateBanner').hidden=updateDismissed||!['downloading','preparing','applying','ready','failed'].includes(phase);
  const labels={downloading:'Downloading update in the background…',preparing:'Preparing update…',applying:'Installing update…',ready:'Update ready. Restart now or keep working.',failed:'Update failed: {0}'};
  $('updateBannerText').textContent=tr(labels[phase]||'',updateState.error||'');
  if(phase==='downloading'&&updateState.total)$('updateBannerText').textContent+=' '+Math.floor((updateState.downloaded||0)/updateState.total*100)+'%';
  $('updateRestart').hidden=!ready;$('updateLater').hidden=busy;
  renderManualStatus();
}
async function pollUpdate(){
  clearTimeout(updatePoll);
  try{updateState=await native('updateStatus');paintUpdate();}catch{}
  updatePoll=setTimeout(pollUpdate,['downloading','preparing','applying'].includes(updateState.phase)?500:5000);
}
async function restartForUpdate(){closeUpdatePrompt();await window.requestClose('restartUpdate');}
if(typeof document!=='undefined'){
 $('updateRestart').onclick=restartForUpdate;
 $('updateLater').onclick=()=>{updateDismissed=true;paintUpdate();};
}
