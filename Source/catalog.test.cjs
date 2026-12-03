const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const C=require('./web/core.js');
const S=require('./web/simulation-core.js');
const Edit=require('./web/project-edit.js');
const i18n=require('./web/i18n.js');
const legacy=JSON.parse(fs.readFileSync(path.join(__dirname,'tests/legacy-catalog.json'),'utf8'));
assert.equal(new Set(C.catalog.map(t=>t.kind)).size,C.catalog.length);
assert.equal(C.catalog.length,96);
assert.equal(C.make('unrecognized-kind',0,0).kind,'custom');
for(const entry of legacy) {
  const part=C.make(entry.kind,0,0);
  assert.deepEqual(part.pins,entry.pins,entry.kind+' preserves pin labels');
  if(entry.kind==='pi')part.piPins=[1,11,25];
  assert.deepEqual(C.ports(part).map(({key,x,y,dx,dy})=>({key,x,y,dx,dy})),entry.ports,entry.kind+' preserves terminal keys and positions');
}
const supported=[];
for(const item of C.catalog) {
  assert(C.categories.some(c=>c.id===item.category),item.kind+' has a category');
  assert.equal(item.roles.length,item.pins.length,item.kind+' has terminal roles');
  assert.equal(item.standard.verified,false,'No unverified exact IEC claims');
  assert.equal(item.standard.reference,null);
  assert(item.valueLabel);
  assert.equal(typeof i18n.english(item.name),'string');
  const part=C.make(item.kind,200,200);
  const before=JSON.stringify(part);
  for(const angle of [0,90,180,270]) {
    part.rotation=item.kind==='pi'?0:angle;
    const ports=C.ports(part), box=C.rect(part);
    assert.equal(new Set(ports.map(p=>p.key)).size,ports.length);
    assert.equal(new Set(ports.map(p=>p.x+','+p.y)).size,ports.length,item.kind+' has distinct terminals');
    for(const port of ports) {
      assert([port.x,port.y,port.dx,port.dy].every(Number.isFinite));
      assert.equal(Math.abs(port.dx)+Math.abs(port.dy),1);
      if(!legacy.some(t=>t.kind===item.kind))assert(port.x>=box.x&&port.x<=box.x+box.w&&port.y>=box.y&&port.y<=box.y+box.h,item.kind+' bounds include new terminals');
    }
    const drawing={version:2,title:item.name,parts:[part],wires:[]};
    assert.deepEqual(C.importDoc(drawing),drawing);
    assert(!/NaN|undefined|Infinity/.test(C.svg(drawing,{printing:true})),item.kind+' exports valid coordinates');
    assert(!C.svg(drawing,{printing:true}).includes('data-pin'));
  }
  part.rotation=0;
  assert.equal(JSON.stringify(part),before,'Rendering never mutates the component');
  assert.equal(S.compile({version:2,title:'',parts:[part],wires:[]}).parts[0].model,item.simulation.model);
  if(item.simulation.status==='dc')supported.push(item.kind);
  if(item.parameters.length) {
    part.parameters=C.parametersFor(part);
    assert.deepEqual(C.importDoc({version:2,title:'',parts:[part],wires:[]}).parts[0].parameters,part.parameters);
    for(const spec of item.parameters) {
      assert(spec.value>=spec.min&&spec.value<=spec.max);
      for(const value of [NaN,Infinity,'5',null,spec.min-1,spec.max+1])assert.throws(()=>C.validateParameters({...part,parameters:{[spec.key]:value}}));
    }
  }
  assert.throws(()=>C.validateParameters({...part,parameters:{unknown:1}}));
  for(const value of [null,[],true,4])assert.throws(()=>C.validateParameters({...part,parameters:value}));
}
assert(supported.includes('lamp'));
for(const t of legacy.filter(t=>t.supported))assert(supported.includes(t.kind),'Legacy model remains supported: '+t.kind);
assert.equal(supported.length,87);
assert.equal(C.catalog.filter(t=>t.simulation.status==='protocol').length,8);
assert.equal(C.catalog.filter(t=>t.simulation.model==='none').length,1);
let drawing={version:2,title:'Parameters',parts:[],wires:[]};
drawing=Edit.apply(drawing,[{op:'add_part',kind:'lamp',id:'lamp',x:0,y:0,changes:{parameters:{ratedPower:2}}}]).project;
assert.equal(drawing.parts[0].parameters.ratedPower,2);
assert.throws(()=>Edit.apply(drawing,[{op:'update_part',id:'lamp',changes:{parameters:{ratedPower:-1}}}]));
assert.equal(drawing.parts[0].parameters.ratedPower,2,'Failed edits are atomic');
drawing=Edit.apply(drawing,[{op:'update_part',id:'lamp',changes:{parameters:null}}]).project;
assert.equal(drawing.parts[0].parameters,undefined);
console.log('PASS: 96 classified templates, legacy terminal compatibility, new bounds/rotations, parameter persistence/validation, explicit model coverage and atomic edits');

for(const fn of ['rcExample','motorExample','counterExample','busExample','adcExample']){const d=C[fn]();assert.deepEqual(C.importDoc(d),d);assert(S.analyze(d).ready,fn+' has complete models');}
const badSettings=C.rcExample();for(const traceOptions of [{duration:-1},{samples:true},{initial:1},{parts:['x','x']},{switches:{x:1}}])assert.throws(()=>C.importDoc({...badSettings,simulation:{version:1,code:'',traceOptions}}));
assert.throws(()=>C.importDoc({...badSettings,simulation:{version:1,code:'',analysis:'unknown'}}));
assert.throws(()=>C.validateParameters({...C.make('dff',0,0),parameters:{initialState:.5}}));
