const assert=require('node:assert/strict');
const path=require('node:path');
module.exports=async function checkCompletion(page,directory){
  await page.locator('#simulateMode').click();
  async function example(name){
    await page.locator('#simulationCircuitExample').selectOption(name);await page.locator('#loadCircuitExample').click();
    await page.waitForFunction(()=>!simulationBusy);
  }
  await example('motor');assert.equal(await page.locator('#traceDuration').inputValue(),'1');
  await page.locator('#simulationStart').click();await page.waitForFunction(()=>simulationState?.trace&&!simulationBusy);
  const motor=await page.evaluate(()=>simulationState.measurements.find(m=>m.model==='motor'));
  assert(motor.device.rpm>500&&motor.device.rpm<900);
  await page.locator('#traceQuantity').selectOption('rpm');
  assert((await page.locator('#traceTime').textContent()).includes('rpm'));
  await page.screenshot({path:path.join(directory,'11-motor-startup.png')});
  await page.locator('#simulationStop').click();await example('logic');
  await page.locator('#simulationStart').click();await page.waitForFunction(()=>simulationState?.trace&&!simulationBusy);
  assert.equal(await page.evaluate(()=>simulationState.measurements.find(m=>m.model==='counter').device.count),5);
  await page.locator('#traceQuantity').selectOption('count');
  await page.screenshot({path:path.join(directory,'12-clock-counter.png')});
  await page.locator('#simulationStop').click();await example('bus');
  assert.equal(await page.locator('#protocolScopeNote').isVisible(),true);
  await page.locator('#simulationStart').click();
  await page.waitForFunction(()=>simulationState?.measurements.some(m=>m.model==='oled'&&m.device.display.some(Boolean))&&$('simulationConsole').textContent.includes('OLED: PIWIRE'));
  assert((await page.locator('#simulationConsole').textContent()).includes('Temperature: 25'));
  assert.equal(await page.locator('.simulation-device-state rect[fill="#071b26"]').count(),1);
  await page.screenshot({path:path.join(directory,'13-i2c-temperature-oled.png')});
  await page.locator('#simulationStop').click();await example('adc');await page.locator('#simulationStart').click();
  await page.waitForFunction(()=>$('simulationConsole').textContent.includes('ADC CH0:')&&simulationState?.state==='completed');
  const code=await page.evaluate(()=>simulationState.measurements.find(m=>m.model==='adc').device.code);
  assert(code>=511&&code<=512);
  assert(await page.evaluate(()=>{const p=doc.parts.find(p=>p.kind==='adc'),box=C.rect(p),reading=$('scene').querySelector(`[data-part="${p.id}"] .simulation-reading`);return Number(reading.getAttribute('y'))>box.y+box.h-p.y;}),'ADC measurements are below the tall symbol');
  await page.screenshot({path:path.join(directory,'14-spi-adc.png')});
  await page.locator('#simulationStop').click();await page.locator('#drawingMode').click();
  await page.evaluate(()=>{selected=doc.parts.find(p=>p.kind==='adc').id;inspect();});
  assert((await page.locator('#componentSupport').textContent()).includes('Python'));
  await page.evaluate(()=>showProject(C.transistorExample()));
  console.log('PASS: motor rpm curve, clock/counter state, functional I2C temperature/OLED and GPIO Zero SPI ADC examples');
};
