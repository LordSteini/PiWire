const assert=require('node:assert/strict'),path=require('node:path');
module.exports=async function checkUpdater(application,page,directory){
  await application.evaluate(({app,dialog})=>{
    const u=require(require('node:path').join(app.getAppPath(),'updates.cjs'));
    u.testOriginal={check:u.check,fetchAsset:u.fetchAsset,status:u.status,arm:u.arm,message:dialog.showMessageBox};
    let state={phase:'idle'};u.testRestarts=0;
    u.check=async()=>[{tag_name:'v2.5.1',assets:[{name:'PiWire-2.5.1-Linux-x64.deb'}]}];
    u.fetchAsset=async()=>{state={phase:'downloading',downloaded:20,total:100};await new Promise(r=>setTimeout(r,700));state={phase:'preparing'};await new Promise(r=>setTimeout(r,700));state={phase:'ready',version:'2.5.1'};};
    u.status=async()=>state;u.arm=async()=>{u.testRestarts++;return true;};
  });
  try{
    await page.evaluate(()=>offerUpdate({tag_name:'v2.5.1',asset:'PiWire-2.5.1-Linux-x64.deb'},'2.5.1',()=>true));
    await page.locator('#updateActions button.primary').click();
    await page.waitForFunction(()=>!$('updateDialog').open&&updateState.phase==='downloading');
    const before=await page.locator('#zoomLabel').textContent();await page.locator('#zoomIn').click();assert.notEqual(await page.locator('#zoomLabel').textContent(),before,'work continues during background download');
    await page.waitForFunction(()=>updateState.phase==='ready');await page.screenshot({path:path.join(directory,'20-background-update-ready.png')});
    await page.locator('#updateLater').click();assert.equal(await page.locator('#updateBanner').isVisible(),false);
    await page.evaluate(()=>{doc.title='Unsaved update test';changed();});
    await application.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1});});
    await page.evaluate(()=>restartForUpdate());
    assert.equal(await application.evaluate(({app})=>require(require('node:path').join(app.getAppPath(),'updates.cjs')).testRestarts),0,'cancelled Save keeps the old process and never arms installation');
  }finally{
    await application.evaluate(({app,dialog})=>{const u=require(require('node:path').join(app.getAppPath(),'updates.cjs')),o=u.testOriginal;u.check=o.check;u.fetchAsset=o.fetchAsset;u.status=o.status;u.arm=o.arm;dialog.showMessageBox=o.message;delete u.testOriginal;});
    await page.evaluate(()=>{clearTimeout(updatePoll);updateState={phase:'idle'};paintUpdate();showProject(C.transistorExample());});
  }
  console.log('PASS: background update UI, editing while downloading, ready/later and Save-cancel before restart (offline fixture, no release download)');
};
