// Run against the actual packaged Electron app, with its bundled Python/ngspice.
const { _electron: electron }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
(async()=>{
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'piwire-ui-'));
  const executablePath=path.resolve(process.argv[2]);
  const application=await electron.launch({executablePath,args:['--no-sandbox','--user-data-dir='+temporary],env:{...process.env,PYTHONUTF8:'1'}});
  try{
    const page=await application.firstWindow(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.waitForSelector('#simulateMode');
    if(await page.locator('#tourExit').isVisible())await page.locator('#tourExit').click();
    await page.evaluate(()=>window.openExternalProject(JSON.stringify(C.tourExample())));
    await page.locator('#simulateMode').click();
    await page.locator('#loadSimulationExample').click();
    await page.locator('#simulationStart').click();
    await page.waitForFunction(()=>simulationState?.state==='running'&&simulationState.gpio?.some(p=>p.bcm===22&&p.high));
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
    await page.locator('#simulationReset').click();
    await page.locator('#drawingMode').click();
    assert.equal(await page.locator('#simulationPane').isVisible(),false);
    const persisted=await page.evaluate(()=>C.importDoc(JSON.parse(JSON.stringify(doc))).simulation.code);
    assert.match(persisted,/specific failure/);
    assert.deepEqual(errors,[]);
    console.log('PASS: packaged editor, simulation mode, real Python, buttons, keyboard focus, GPIO display, errors, reset and code persistence');
  }finally{await application.evaluate(({app})=>app.exit(0)).catch(()=>{});await application.close().catch(()=>{});fs.rmSync(temporary,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
