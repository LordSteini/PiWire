'use strict';
const sync=require('node:fs');
const {app}=require('electron'),{spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs/promises');
const root=()=>path.join(app.getPath('userData'),'updater');
const kind=()=>process.platform==='win32'?'windows':process.env.APPIMAGE?'appimage':sync.realpathSync(app.getPath('exe'))==='/opt/piwire/piwire'?'deb':'unsupported';
const target=()=>process.platform==='win32'?path.dirname(app.getPath('exe')):process.env.APPIMAGE?sync.realpathSync(process.env.APPIMAGE):'/opt/piwire';
function request(action,data={}){
 const runtime=path.join(__dirname,'simulation/runtime',process.platform==='win32'?'windows-x86_64':'linux-x86_64','python',process.platform==='win32'?'python.exe':'bin/python3');
 const env={...process.env,PYTHONDONTWRITEBYTECODE:'1',PYTHONUTF8:'1'};delete env.PYTHONHOME;delete env.PYTHONPATH;
 return new Promise((resolve,reject)=>{
  const child=spawn(runtime,[path.join(__dirname,'updater/manager.py')],{env,stdio:['pipe','pipe','pipe'],windowsHide:true});let output='',error='';
  const timer=setTimeout(()=>{child.kill();reject(Error('Update preparation timed out'));},600000);
  child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>error=(error+b).slice(-2000));child.on('error',e=>{clearTimeout(timer);reject(e);});
  child.on('exit',()=>{clearTimeout(timer);try{const r=JSON.parse(output);r.error?reject(Error(r.error)):resolve(r.result);}catch{reject(Error(error||'Update helper failed'));}});
  child.stdin.on('error',reject);child.stdin.end(JSON.stringify({action,root:root(),kind:kind(),target:target(),current:app.getVersion(),...data}));
 });
}
async function status(){try{const s=JSON.parse(await fs.readFile(path.join(root(),'pending.json'),'utf8'));return s.target===target()?s:{phase:'idle'};}catch{return {phase:'idle'};}}
async function arm(restart=false){const s=await status();if(!['ready','applying'].includes(s.phase))return false;await request('arm',{restart,pid:process.pid});return true;}
async function resume(){const s=await status();if(s.phase==='applying'||s.phase==='ready'&&s.version!==app.getVersion()){await arm(true);return true;}return false;}
module.exports={root,request,status,arm,resume,kind};
