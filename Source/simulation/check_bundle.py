"""Check the finished macOS app using only its bundled simulation dependencies."""
import json
import os
from pathlib import Path
import select
import subprocess
import sys
import time


def check(app):
    simulation=Path(app).resolve()/'Contents/Resources/simulation'
    python=simulation/'runtime/python/bin/python3'
    ngspice=simulation/'runtime/ngspice'
    if not python.is_file() or not ngspice.is_file():
        raise RuntimeError('The app must include both Python and ngspice')
    env={key:value for key,value in os.environ.items() if not key.startswith(('PIWIRE_','PYTHON','DYLD_'))}
    env['PATH']='/usr/bin:/bin'
    child=subprocess.Popen([str(python),'-u',str(simulation/'host.py')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=env,cwd='/tmp')
    sequence=0
    def request(action,data=None):
        nonlocal sequence
        sequence+=1
        child.stdin.write(json.dumps(dict(id=sequence,action=action,data=data or {}))+'\n');child.stdin.flush()
        ready,_,_=select.select([child.stdout],[],[],15)
        if not ready:raise RuntimeError('Bundled service did not respond')
        line=child.stdout.readline()
        if not line:raise RuntimeError('Bundled Python exited: '+child.stderr.read())
        response=json.loads(line)
        if response.get('error'):raise RuntimeError(response['error'])
        return response['result']
    def part(id,model,nodes,value='',**kw):return dict(id=id,name=id,kind=model,model=model,nodes=nodes,value=value,**kw)
    circuit=dict(version=1,nodeCount=4,parts=[part('pi','pi',[1,2,0],pins=[11,16,25]),part('r','resistor',[1,3],'330 Ω'),part('led','led',[3,0]),part('button','button',[2,0])])
    try:
        status=request('status')
        if not status['ngspice'] or not status['gpiozero']:raise RuntimeError('The app is missing simulation dependencies')
        code='from gpiozero import LED, Button\nfrom time import sleep\nled=LED(17)\nbutton=Button(23)\nbutton.when_pressed=led.on\nbutton.when_released=led.off\nprint("ready")\nwhile True: sleep(1)\n'
        initial=request('start',dict(circuit=circuit,code=code))
        def wait(predicate):
            until=time.monotonic()+10
            while time.monotonic()<until:
                result=request('poll')
                if result['state']=='error':raise RuntimeError(result.get('console','Python program failed'))
                if predicate(result):return
                time.sleep(.03)
            raise RuntimeError('Bundled circuit did not reach the expected state')
        if 'ready' not in initial['console']:wait(lambda r:'ready' in r['console'])
        request('switch',dict(part='button',closed=True))
        wait(lambda r:next(m['current'] for m in r['measurements'] if m['id']=='led')>.001)
        request('switch',dict(part='button',closed=False))
        wait(lambda r:abs(next(m['current'] for m in r['measurements'] if m['id']=='led'))<.00001)
        request('stop')
        print('PASS: packaged Python, ngspice and GPIO Zero run the interactive circuit without system dependencies')
    finally:
        child.stdin.close()
        try:child.wait(timeout=10)
        except subprocess.TimeoutExpired:child.kill();child.wait()


if __name__=='__main__':check(sys.argv[1])
