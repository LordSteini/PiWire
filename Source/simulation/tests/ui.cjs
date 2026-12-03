// Run against the actual packaged Electron app, with its bundled Python/ngspice.
const { _electron: electron }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
(async()=>{
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'piwire-ui-'));
  const liveState=path.join(temporary,'Live connection');
  const executablePath=path.resolve(process.argv[2]);
  let application=await electron.launch({executablePath,args:[...(process.env.PIWIRE_TEST_SANDBOX==='1'?[]:['--no-sandbox']),'--user-data-dir='+temporary],env:{...process.env,PYTHONUTF8:'1',XDG_CONFIG_HOME:temporary,PYTHONHOME:path.join(temporary,'invalid-python-home'),PIWIRE_MCP_STATE_DIR:liveState}});
  try{
    const page=await application.firstWindow(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.waitForSelector('#simulateMode');
    await page.waitForFunction(()=>typeof preferences!=='undefined'&&preferences!==undefined);
    if(await page.locator('#tourExit').isVisible())await page.locator('#tourExit').click();
    const catalogChecks=fs.readFileSync(path.resolve(__dirname,'../../tests/catalog-ui.js'),'utf8');
    console.log('PASS:',await page.evaluate(catalogChecks+'\nrunCatalogChecks();'));
    const reviewDirectory=path.resolve(__dirname,'../../build/catalog-check');
    fs.mkdirSync(reviewDirectory,{recursive:true});
    await page.evaluate(()=>{
      preferences.language='de';applyLanguage();$('search').value='';$('partCategory').value='analog';palette();
      const parts=['battery','lamp','pnp','opampPowered','rgbLed','dpdt'].map((kind,i)=>C.make(kind,260+(i%3)*260,200+Math.floor(i/3)*280));
      showProject({version:2,title:'Elektronikbauteile',parts,wires:[]});selected=parts.find(p=>p.kind==='lamp').id;inspect();render();fit();
    });
    await page.screenshot({path:path.join(reviewDirectory,'catalog-editor-de.png')});
    await page.evaluate(()=>{preferences.language='en';applyLanguage();setEditorAppearance('dark');});
    await page.screenshot({path:path.join(reviewDirectory,'catalog-editor-en-dark.png')});
    await page.evaluate(()=>{preferences.language='de';applyLanguage();});
    await require('./hardening-ui.cjs')(page,path.resolve(__dirname,'../../build/simulation-review'));
    await require('./dc-models-ui.cjs')(page,path.resolve(__dirname,'../../build/simulation-review'));
    await require('./transient-ui.cjs')(page,path.resolve(__dirname,'../../build/simulation-review'));
    await require('./completion-ui.cjs')(page,path.resolve(__dirname,'../../build/simulation-review'));
    await require('./settings-ui.cjs')(page,path.resolve(__dirname,'../../build/simulation-review'));
    await require('./workflow-ui.cjs')(application,page,path.resolve(__dirname,'../../build/simulation-review'),temporary);
    await require('./updater-ui.cjs')(application,page,path.resolve(__dirname,'../../build/simulation-review'));
    await page.evaluate(()=>window.openExternalProject(JSON.stringify(C.tourExample())));
    await page.locator('#simulateMode').click();
    await page.locator('#simulationExecution').selectOption('python');
    const editor=page.locator('#simulationCode');
    await editor.fill('if True:');await editor.press('End');await editor.press('Enter');
    assert.equal(await editor.inputValue(),'if True:\n    ','Python auto-indent');
    await page.keyboard.press('Control+z');
    await page.waitForFunction(()=>document.getElementById('simulationCode').value==='if True:');
    await editor.fill('');
    await page.locator('#loadSimulationExample').click();
    await page.locator('#simulationStart').click();
    await page.waitForFunction(()=>simulationState?.state==='running'&&simulationState.gpio?.some(p=>p.bcm===22&&p.high));
    await page.screenshot({path:path.resolve(__dirname,'../../build/simulation-review/06-gpio-traffic-light.png')});
    const button=await page.evaluate(()=>doc.parts.find(p=>p.kind==='button').id);
    const target=page.locator(`[data-part="${button}"]`);
    await target.focus();await page.keyboard.down('Space');
    await page.waitForFunction(()=>simulationState.gpio.some(p=>p.bcm===17&&p.high)&&simulationState.gpio.some(p=>p.bcm===22&&!p.high));
    assert.equal(await target.evaluate(e=>document.activeElement===e),true,'button focus survives rendering');
    await page.keyboard.up('Space');
    await page.waitForFunction(()=>simulationState.gpio.some(p=>p.bcm===22&&p.high));
    const before=await page.evaluate(()=>doc.parts.length);
    await page.keyboard.press('Control+d');
    assert.equal(await page.evaluate(()=>doc.parts.length),before,'simulation cannot modify the schematic');
    await page.locator('#simulationStop').click();
    await page.waitForFunction(()=>simulationState?.state==='idle');
    await page.locator('#simulationCode').fill('x=1\nraise ValueError("specific failure")');
    await page.locator('#simulationStart').click();
    await page.waitForFunction(()=>simulationState?.state==='error');
    assert.equal(await page.locator('#simulationError').isVisible(),true);
    assert.equal(await page.evaluate(()=>simulationState.errorLine),2);
    const imported='print("Grün from file")\n';
    const pythonFile=path.join(temporary,'import.py'),exportFile=path.join(temporary,'export.py');
    fs.writeFileSync(pythonFile,imported,'utf8');
    await application.evaluate(({dialog},file)=>{
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
      dialog.showMessageBox=async()=>({response:0});
    },pythonFile);
    await page.locator('#openPython').click();
    await page.waitForFunction(expected=>document.getElementById('simulationCode').value===expected,imported);
    await application.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},exportFile);
    await page.locator('#savePython').click();
    for(let i=0;i<50&&!fs.existsSync(exportFile);i++)await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(fs.readFileSync(exportFile,'utf8'),imported,'Python import/export preserves UTF-8');
    await page.locator('#simulationReset').click();
    await page.locator('#drawingMode').click();
    assert.equal(await page.locator('#simulationPane').isVisible(),false);
    const persisted=await page.evaluate(()=>C.importDoc(JSON.parse(JSON.stringify(doc))).simulation.code);
    assert.equal(persisted,imported);
    const projectFile=path.join(temporary,'saved.piwire');
    await application.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},projectFile);
    await page.evaluate(()=>save());
    assert.equal(JSON.parse(fs.readFileSync(projectFile,'utf8')).simulation.code,imported,'native project save persists code');
    await liveEditor(application,page,executablePath,temporary,projectFile,liveState);
    assert.deepEqual(errors,[]);
    // Exercise the real close/relaunch and one-shot project handoff without installing a package into this test app.
    await application.evaluate(({app})=>{process.mainModule.require(app.getAppPath()+'/updates.cjs').arm=async()=>true;});
    await page.evaluate(async()=>{await native('reset');showProject({...C.rcExample(),title:'Update restart restoration'});await setPreferences({accentColor:'#8050dd'});});
    const closed=application.waitForEvent('close');
    await page.evaluate(()=>window.requestClose('restartUpdate')).catch(error=>{if(!/closed|destroyed/i.test(error.message))throw error;});
    await closed;
    application=await electron.launch({executablePath,args:[...(process.env.PIWIRE_TEST_SANDBOX==='1'?[]:['--no-sandbox']),'--user-data-dir='+temporary],env:{...process.env,PYTHONUTF8:'1',XDG_CONFIG_HOME:temporary,PIWIRE_MCP_STATE_DIR:liveState}});
    const restarted=await application.firstWindow();
    await restarted.waitForFunction(()=>typeof doc!=='undefined'&&doc.title==='Update restart restoration'&&preferences?.accentColor==='#8050dd');
    assert.equal(await restarted.evaluate(()=>doc.simulation.analysis),'transient');
    assert.equal(await restarted.evaluate(()=>JSON.stringify(doc)===saved),true);
    console.log('PASS: actual update restart restores the clean project, analysis settings and custom accent preference');
    console.log('PASS: packaged editor, simulation mode, real Python, buttons, keyboard focus, GPIO display, errors, reset and code persistence');
  }catch(error){const page=await application.firstWindow();console.error('UI diagnostics:',await page.evaluate(()=>({status:document.getElementById('simulationStatus').textContent,console:document.getElementById('simulationConsole').textContent,state:simulationState?.state,busy:simulationBusy,code:document.getElementById('simulationCode').value})).catch(()=>null));throw error;}finally{await application.evaluate(({app})=>app.exit(0)).catch(()=>{});await application.close().catch(()=>{});fs.rmSync(temporary,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});

async function liveEditor(application,page,executable,workspace,projectFile,state) {
  const sourceMcp=path.resolve(__dirname,'../../mcp');
  const {Client}=require(require.resolve('@modelcontextprotocol/client',{paths:[sourceMcp]}));
  const {StdioClientTransport}=require(require.resolve('@modelcontextprotocol/client/stdio',{paths:[sourceMcp]}));
  const mcp=path.join(path.dirname(executable),'resources','app','mcp');
  const client=new Client({name:'piwire-editor-check',version:'1'});
  const env={...process.env,PIWIRE_MCP_STATE_DIR:state};
  const transport=new StdioClientTransport({command:path.join(mcp,'runtime','linux-x64','node'),
    args:[path.join(mcp,'server.mjs'),'--workspace',workspace],env});
  await client.connect(transport);
  const call=async(name,args={})=>{
    const result=await client.callTool({name,arguments:args});
    assert.ok(!result.isError,JSON.stringify(result.content));
    return result.structuredContent;
  };
  try {
    assert.deepEqual(await call('editor_status'),{documents:[]});
    await application.evaluate(({dialog},folder)=>{
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
    },workspace);
    await page.evaluate(()=>{checkpoint();doc.title='Unsaved editor title';changed();openSettings();});
    await page.locator('[data-settings-page="agents"]').click();
    await page.locator('#mcpAccessSetting').selectOption('edit');
    await page.locator('#mcpPythonSetting').check();
    await page.waitForFunction(()=>preferences.mcpAccess==='edit'&&preferences.mcpPython===true);
    await page.locator('#mcpChoose').click();
    await page.locator('#mcpShare').click();
    await page.locator('#closeSettings').click();
    await page.locator('#mcpIndicator').waitFor();
    const [opened]=(await call('editor_status')).documents;
    assert.equal(opened.title,'Unsaved editor title');
    const target={document:opened.id};
    const read=await call('project_read',{target});
    const changed=await call('project_apply',{target,revision:read.revision,operations:[{op:'set_title',title:'MCP editor title'}]});
    assert.equal(await page.locator('#title').textContent(),'MCP editor title');
    await page.locator('#undo').click();
    assert.equal(await page.locator('#title').textContent(),'Unsaved editor title');
    const current=(await call('project_read',{target})).revision;
    assert.notEqual(current,changed.revision);
    await call('editor_save',{document:opened.id,revision:current});
    assert.equal(JSON.parse(fs.readFileSync(projectFile,'utf8')).title,'Unsaved editor title');
    const fixture=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../Beispiel-Ampel.piwire'),'utf8'));
    const programmed=await call('project_apply',{target,revision:current,operations:[{op:'set_program',code:fixture.simulation.code}]});
    await call('simulation_start',{target,revision:programmed.revision,mode:'python'});
    await page.waitForFunction(()=>simulationState?.gpio?.some(pin=>pin.bcm===22&&pin.high));
    const button=await page.evaluate(()=>doc.parts.find(part=>part.kind==='button').id);
    await call('simulation_switch',{target,part:button,closed:true});
    await page.waitForFunction(()=>simulationState.gpio.some(pin=>pin.bcm===17&&pin.high));
    const stopped=await call('simulation_stop',{target});
    assert.equal(stopped.state,'idle');
    async function replaceShared(exampleFile){
      const current=await call('project_read',{target});
      const example=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../'+exampleFile),'utf8'));
      const operations=[...current.project.parts.map(p=>({op:'remove_part',id:p.id})),
        ...example.parts.map(p=>({op:'add_part',id:p.id,kind:p.kind,x:p.x,y:p.y,changes:{name:p.name,value:p.value,rotation:p.rotation,...(p.parameters?{parameters:p.parameters}:{}),...(p.kind==='pi'?{piPins:p.piPins}:{})}})),
        ...example.wires.map(w=>({op:'add_wire',a:w.a,b:w.b,changes:{color:w.color,bends:w.bends,manual:w.manual??false}}))];
      const result=await call('project_apply',{target,revision:current.revision,operations});return {example,revision:result.revision};
    }
    const rc=await replaceShared('Beispiel-RC.piwire'),cap=rc.example.parts.find(p=>p.kind==='capacitor').id;
    await call('simulation_transient',{target,revision:rc.revision,options:{duration:.05,samples:101,parts:[cap]}});
    await call('simulation_trace_point',{target,index:20});
    const csv=(await call('simulation_trace_csv',{target})).csv;
    assert(Math.abs(Number(csv.trim().split('\r\n')[21].split(',')[1])-3.1605)<.001);
    await call('simulation_stop',{target});
    const adc=await replaceShared('Beispiel-ADC.piwire'),pot=adc.example.parts.find(p=>p.kind==='pot').id;
    await call('simulation_start',{target,revision:adc.revision,mode:'dc'});
    const adjusted=await call('simulation_input',{target,part:pot,parameter:'position',value:100});
    assert.equal(adjusted.inputs[pot].position,100);assert.equal((await call('project_read',{target})).revision,adc.revision);
    await call('simulation_stop',{target});
    console.log('PASS: shared-editor measured CSV after cursor movement and ephemeral live ADC input');
    await page.locator('#mcpIndicator').click();
    assert.deepEqual(await call('editor_status'),{documents:[]});
    const denied=await client.callTool({name:'project_read',arguments:{target}});
    assert.ok(denied.isError);
    await page.locator('#drawingMode').click();
    fs.writeFileSync(projectFile,JSON.stringify({...fixture,title:'External edit'}));
    assert.equal(await page.evaluate(()=>save()),false);
    assert.equal(JSON.parse(fs.readFileSync(projectFile,'utf8')).title,'External edit');
    console.log('PASS: shared editor state, undo and save, live GPIO, revocation and external-save conflicts');
  } finally { await client.close(); }
}
