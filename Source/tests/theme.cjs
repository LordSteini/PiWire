const assert=require('node:assert/strict'),T=require('../web/theme.js');
for(const dark of [false,true])for(const color of ['#ffffff','#000000','#ff0000','#00ff00','#0000ff','#ffff00','#123456','#dd77aa']){
 const p=T.palette(color,dark),surface=dark?'#1d2b2f':'#ffffff';
 assert(T.contrast(p['--accent'],surface)>=4.5);assert(T.contrast(p['--action'],p['--on-accent'])>=4.5);assert(T.contrast(p['--action-hover'],p['--on-accent'])>=4.5);
}
assert.throws(()=>T.palette('url(unsafe)',false));console.log('PASS: custom accent colour contrast in light/dark, button/hover text and invalid values');
