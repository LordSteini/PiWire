'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
class SimulationHost {
  constructor(){this.process=null;this.pending=new Map();this.serial=0;}
  request(action,data={}) {
    if(!this.process) {
      const root=path.join(__dirname,'simulation');
      const target=(process.platform==='win32'?'windows':'linux')+'-x86_64';
      const bundled=path.join(root,'runtime',target,process.platform==='win32'?'python/python.exe':'python/bin/python3');
      const python=process.env.PIWIRE_PYTHON||bundled;
      if(!fs.existsSync(python))return Promise.reject(Error('The bundled simulation runtime is missing. Extract the complete PiWire package.'));
      const environment={...process.env,PYTHONUTF8:'1'};
      delete environment.PYTHONHOME;delete environment.PYTHONPATH;environment.PYTHONDONTWRITEBYTECODE='1';
      const child=spawn(python,['-u',path.join(root,'host.py')],{stdio:['pipe','pipe','pipe'],windowsHide:true,env:environment});
      this.process=child;
      let buffer='',diagnostics='';
      child.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-3000);});
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',chunk=>{
        buffer+=chunk;
        let index;
        while((index=buffer.indexOf('\n'))>=0) {
          const line=buffer.slice(0,index);buffer=buffer.slice(index+1);
          try {
            const message=JSON.parse(line),pending=this.pending.get(message.id);
            if(pending){this.pending.delete(message.id);clearTimeout(pending.timeout);message.error?pending.reject(Error(message.error)):pending.resolve(message.result);}
          } catch(error){console.error('Invalid simulation response',error);}
        }
      });
      const fail=error=>{
        if(this.process!==child)return;
        this.process=null;
        for(const request of this.pending.values()){clearTimeout(request.timeout);request.reject(Error('Simulation runtime unavailable: '+error));}
        this.pending.clear();
      };
      child.on('error',fail);
      child.stdin.on('error',fail);
      child.on('exit',code=>fail(diagnostics||`Bundled Python exited (${code}).`));
    }
    return new Promise((resolve,reject)=>{
      const id=++this.serial;
      const timeout=setTimeout(()=>{this.pending.delete(id);reject(Error('Simulation request timed out'));this.close();},action==='transient'?30000:15000);
      this.pending.set(id,{resolve,reject,timeout});
      this.process.stdin.write(JSON.stringify({id,action,data})+'\n');
    });
  }
  close(){if(this.process)this.process.stdin.end();}
}
module.exports={SimulationHost};
