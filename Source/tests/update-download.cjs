'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
module.exports=(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'piwire-update-network-'));
 try{
  const body=Buffer.from('verified package bytes'),name=process.platform==='win32'?'PiWire-2.5.1-Windows-x64-Setup.exe':'PiWire-2.5.1-Linux-x64.deb';
  const hash='sha256:'+crypto.createHash('sha256').update(body).digest('hex');
  async function scenario(digest,size=body.length){
   let prepared=null;
   const exports={};const mod={exports};
   const fake={app:{},shell:{},net:{fetch:async url=>url.includes('api.github.com')?{ok:true,json:async()=>[{tag_name:'v2.5.1',assets:[{name,size,digest}]}]}:{ok:true,url:'https://release-assets.githubusercontent.com/package',body:[body]}}};
   const runtime={root:()=>root,kind:()=>process.platform==='win32'?'windows':'deb',request:async(action,data)=>{prepared={action,data};},status:async()=>({phase:'idle'})};
   const code=await fs.readFile(path.join(__dirname,'../electron/updates.cjs'),'utf8');
   vm.runInNewContext(code,{module:mod,exports,process,Buffer,URL,AbortSignal,require:n=>n==='electron'?fake:n==='./update-runtime.cjs'?runtime:require(n)});
   await mod.exports.check();return {updates:mod.exports,prepared:()=>prepared};
  }
  let s=await scenario(null);await assert.rejects(s.updates.fetchAsset(name,'v2.5.1'),/checksum/);assert.equal(s.prepared(),null);
  s=await scenario('sha256:'+'0'.repeat(64));await assert.rejects(s.updates.fetchAsset(name,'v2.5.1'),/verification/);assert.equal(s.prepared(),null);
  s=await scenario(hash,body.length-1);await assert.rejects(s.updates.fetchAsset(name,'v2.5.1'),/size/);assert.equal(s.prepared(),null);
  s=await scenario(hash);await s.updates.fetchAsset(name,'v2.5.1');assert.equal(s.prepared().action,'prepare');assert.equal(s.prepared().data.sha256,hash.slice(7));assert.equal(await fs.readFile(s.prepared().data.package,'utf8'),body.toString());
  console.log('PASS: offline release download requires trusted checksum, rejects truncated/oversized/corrupt bytes and only stages verified packages');
 }finally{await fs.rm(root,{recursive:true,force:true});}
})();
