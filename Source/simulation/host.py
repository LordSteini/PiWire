"""Desktop transport: JSON lines on stdin/stdout, with a disposable code worker."""
import importlib.util
import json
import os
import signal
from pathlib import Path
import subprocess
import sys
import threading
from engine import Circuit, executable
from transient import Trace
import extended_models
import functional_models
import inputs

sys.path.insert(0,str(Path(__file__).parent/'vendor'))


class Host:
    def __init__(self):
        self.lock=threading.RLock();self.circuit=None;self.worker=None;self.logs=[];self.state='idle';self.generation=0;self.error_line=None;self.active=False;self.failure=None;self.trace=None
    def stop(self):
        with self.lock:
            self.generation+=1
            child=self.worker;self.worker=None
            if child:
                if child.poll() is None:
                    try:
                        if os.name != 'nt':os.killpg(child.pid,signal.SIGKILL)
                        else:
                            subprocess.run([str(Path(os.environ.get('SystemRoot','C:/Windows'))/'System32/taskkill.exe'),'/PID',str(child.pid),'/T','/F'],capture_output=True,timeout=5,creationflags=subprocess.CREATE_NO_WINDOW)
                            if child.poll() is None:child.kill()
                    except (ProcessLookupError,PermissionError):
                        # The process may exit between poll and killpg; some
                        # macOS environments restrict process-group signals.
                        if child.poll() is None:
                            try:child.kill()
                            except ProcessLookupError:pass
                child.wait(timeout=5)
                child.stdin.close();child.stdout.close()
            self.state='idle';self.error_line=None
            self.circuit=None;self.active=False;self.failure=None;self.trace=None
    def start(self,data):
        if not isinstance(data,dict) or type(data.get('dc',False)) is not bool:raise ValueError('Invalid simulation start request')
        code=data.get('code')
        if not isinstance(code,str) or len(code.encode())>200000:raise ValueError('Program must be at most 200 KB')
        self.stop()
        with self.lock:
            self.logs=[];self.circuit=None
            candidate=Circuit(data['circuit']);candidate.solve();self.circuit=candidate
            self.active=True;self.failure=None
            if data.get('dc') or not code.strip():
                self.state='running'
                return {**candidate.snapshot(),'inputs':inputs.values(candidate),'state':self.state,'active':True,'console':'','errorLine':None}
            workspace=data.get('workspace')
            self.worker=subprocess.Popen([sys.executable,'-u',str(Path(__file__).with_name('worker.py'))],cwd=workspace,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf-8',bufsize=1,start_new_session=os.name != 'nt',creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            child=self.worker;generation=self.generation
            child.stdin.write(json.dumps({'code':code,'workspace':workspace})+'\n');child.stdin.flush()
            self.state='running'
            threading.Thread(target=self.consume,args=(child,generation),daemon=True).start()
        with self.lock:return {**self.circuit.snapshot(),'inputs':inputs.values(self.circuit),'state':self.state,'active':True,'console':'','errorLine':self.error_line}
    def consume(self,child,generation):
        try:
            for line in child.stdout:
                try:message=json.loads(line)
                except ValueError:continue
                with self.lock:
                    if generation!=self.generation:return
                    if message.get('type')=='gpio':
                        try:response={'result':self.circuit.gpio_request(message)}
                        except Exception as error:response={'error':str(error)}
                        child.stdin.write(json.dumps(response)+'\n');child.stdin.flush()
                    elif message.get('type')=='console':self.logs.append(message.get('text','')[:16000])
                    elif message.get('type')=='error':self.logs.append(message.get('text',''));self.state='error';self.error_line=message.get('line')
                    elif message.get('type')=='done':self.state='completed'
                    self.logs=self.logs[-300:]
            with self.lock:
                if generation==self.generation and self.state=='running':
                    self.state='error';self.logs.append('Python process exited unexpectedly.\n')
        except (OSError,ValueError):pass
    def poll(self):
        with self.lock:
            try:
                result=self.trace.point(self.trace.cursor) if self.trace else self.circuit.solve() if self.circuit else {'gpio':[],'measurements':[],'warnings':[],'switches':{}}
            except Exception as error:
                self.stop();self.state='error';self.failure={'kind':'circuit','message':str(error)}
                self.logs.append(str(error)+'\n')
                result={'gpio':[],'measurements':[],'warnings':[],'switches':{}}
            logs=''.join(self.logs);self.logs=[]
            return {**result,'inputs':inputs.values(self.circuit) if self.circuit and self.active else {},'state':self.state,'active':self.active,'console':logs,'errorLine':self.error_line,'failure':self.failure}
    def action(self,action,data):
        if action=='status':return {'ngspice':bool(executable()),'gpiozero':importlib.util.find_spec('gpiozero') is not None,'python':sys.version.split()[0],'modes':['dc','python','transient'],'buses':['i2c','spi','uart']}
        if action=='start':return self.start(data)
        if action=='transient':
            self.stop()
            with self.lock:
                self.logs=[]
                try:
                    candidate=Circuit(data['circuit']);trace=Trace(candidate,data.get('options',{}))
                    self.circuit=candidate;self.trace=trace;self.state='completed'
                    return {**trace.result(),'state':'completed','active':False,'console':'','errorLine':None}
                except Exception:
                    self.stop();raise
        if action=='input':
            with self.lock:
                if not self.circuit or not self.active:raise ValueError('Start a live DC/Python circuit before changing inputs')
                inputs.apply(self.circuit,data)
                return self.poll()
        if action=='bus':
            with self.lock:
                if not self.circuit or not self.active:raise ValueError('Start a live DC/Python circuit before bus transfers')
                return self.circuit.bus.transfer(data)
        if action=='trace_point':
            with self.lock:
                if not self.trace:raise ValueError('Calculate a time-domain run first')
                return {**self.trace.point(data.get('index')),'state':'completed','active':False,'console':'','errorLine':None}

        if action=='stop':self.stop();return self.poll()
        if action=='reset':
            self.stop()
            with self.lock:self.circuit=None;self.logs=[]
            return self.poll()
        if action=='poll':return self.poll()
        if action=='switch':
            with self.lock:
                if not self.circuit or not self.active:raise ValueError('Start the simulation first')
                if type(data.get('closed')) is not bool:raise ValueError('Switch state must be a boolean')
                part=next((p for p in self.circuit.parts if p['id']==data.get('part')),None)
                if not part or part['model'] not in ('switch','button','closedSwitch','changeover',*extended_models.CONTACTS,*functional_models.CONTACTS):raise ValueError('Not a simulated switch')
                self.circuit.switches[part['id']]=data['closed']
            return self.poll()
        raise ValueError('Unknown simulation action')


def main():
    host=Host()
    try:
        for line in sys.stdin:
            request={}
            try:
                if len(line)>2_000_000:raise ValueError('Simulation request is too large')
                request=json.loads(line)
                result=host.action(request['action'],request.get('data',{}))
                response={'id':request['id'],'result':result}
            except Exception as error:response={'id':request.get('id'),'error':str(error)}
            print(json.dumps(response),flush=True)
    finally:host.stop()


if __name__=='__main__':main()
