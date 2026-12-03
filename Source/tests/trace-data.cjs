const assert=require('node:assert/strict'),T=require('../web/trace-data.js');
const trace={time:[.000001,.01,.02],series:[{part:'cap',name:'=SUM(A1),"unsafe"',voltage:[.0005,3.1605,4.323],current:[.005,.00184,.000677],power:[.00000025,.00581532,.002926671],states:{}}]};
const csv=T.csv(trace),rows=csv.trim().split('\r\n');
assert.equal(rows.length,4);assert(rows[0].includes('"\'=SUM(A1),""unsafe"" (cap) · voltage [V]"'));
assert.equal(rows[2],'0.01,3.1605,0.00184,0.00581532');
assert.equal(T.channels(trace)[1].unit,'A');
assert.throws(()=>T.csv({...trace,time:[0,1]}),/Incomplete/);
assert.throws(()=>T.csv({...trace,time:[0,NaN,2]}),/timestamps/);
console.log('PASS: full-precision SI trace CSV, quoted hostile component labels, timestamps and complete measured columns');
