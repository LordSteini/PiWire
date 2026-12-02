// Shared by the packaged Electron test and the native WebKit editor check.
async function runCatalogChecks() {
  const assert=(condition,message)=>{if(!condition)throw Error('Catalog UI: '+message);};
  const original=structuredClone(doc), originalLanguage=preferences.language;
  if(tourPreview)finishTour();
  if(simulationMode)await simulationSetMode(false);
  preferences.language='de';applyLanguage();
  $('partCategory').value='';$('search').value='';palette();
  assert($('palette').querySelectorAll('[data-kind]').length===C.catalog.length,'all templates appear');
  assert($('palette').querySelectorAll('h3').length===C.categories.length,'categories appear');
  $('search').value='PNP';$('search').dispatchEvent(new Event('input'));
  assert(!!$('palette').querySelector('[data-kind="pnp"]'),'search finds type');
  $('search').value='';$('partCategory').value='logic';$('partCategory').dispatchEvent(new Event('change'));
  assert(!$('palette').querySelector('[data-kind="resistor"]'),'category excludes unrelated parts');
  assert(!!$('palette').querySelector('[data-kind="nand"]'),'category includes digital logic');
  $('partCategory').value='';$('search').value='does-not-exist';palette();
  assert($('palette').textContent.includes('Keine passenden'),'empty search explains result');
  $('search').value='';palette();
  showProject({version:2,title:'Catalog UI',parts:[],wires:[]});
  $('palette').querySelector('[data-kind="lamp"]').click();
  const lamp=doc.parts[0];
  assert(lamp.kind==='lamp','palette click inserts component');
  assert($('componentSupport').textContent.includes('nicht simuliert'),'unsupported model is explicit');
  assert($('partValueTitle').textContent==='Nennspannung','property meaning is translated');
  const power=$('componentParameters').querySelector('[data-parameter="ratedPower"]');
  assert(power&&power.value==='1','rated power has a default');
  $('componentParameters').querySelector('[data-parameter="ratedPower"]').value='2.5';await $('apply').onclick();
  assert(doc.parts[0].parameters.ratedPower===2.5,'additional values are saved');
  assert(C.importDoc(JSON.parse(JSON.stringify(doc))).parts[0].parameters.ratedPower===2.5,'additional values survive roundtrip');
  const before=JSON.stringify(doc);$('componentParameters').querySelector('[data-parameter="ratedPower"]').value='-2';await $('apply').onclick();
  assert(JSON.stringify(doc)===before,'invalid parameter does not modify document');
  $('componentParameters').querySelector('[data-parameter="ratedPower"]').value='2.5';
  undoAction();assert(!doc.parts[0].parameters,'undo restores previous parameters');
  redoAction();assert(doc.parts[0].parameters.ratedPower===2.5,'redo restores parameters');
  selected=doc.parts[0].id;inspect();duplicate();
  assert(doc.parts.length===2&&doc.parts[1].parameters.ratedPower===2.5,'duplicate preserves parameters');
  preferences.language='en';applyLanguage();
  assert($('componentSupport').textContent==='Drawing only — not simulated','English status');
  assert($('partValueTitle').textContent==='Rated voltage','English properties');
  assert($('partCategory').options[0].textContent==='All categories','English category filter');
  $('search').value='temperatur';palette();
  assert(!!$('palette').querySelector('[data-kind="tempSensor"]'),'search also finds the other language');
  const errors=[];
  for(const item of C.catalog) {
    const part=C.make(item.kind,0,0);
    showProject({version:2,title:item.name,parts:[part],wires:[]});selected=part.id;inspect();
    if(!$('pinLegend').textContent&&item.kind!=='pi')errors.push(item.kind+' has no pin legend');
    const group=$('scene').querySelector('[data-part]');
    if(!group||/NaN|undefined|Infinity/.test(group.outerHTML))errors.push(item.kind+' has invalid drawing');
    if($('componentCategory').textContent==='')errors.push(item.kind+' has no category');
  }
  assert(!errors.length,errors.join('; '));
  $('search').value='';$('partCategory').value='';preferences.language=originalLanguage;applyLanguage();showProject(original);palette();
  return {templates:C.catalog.length,categories:C.categories.length,passed:['palette','search','categories','parameter editing','invalid input','undo/redo','duplicate','persistence','German/English','all inspectors']};
}
