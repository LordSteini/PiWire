"""Bounded native ngspice time-domain runs and inspectable sampled frames."""
import bisect
import math
from pathlib import Path
import re
import subprocess
import tempfile
import os
import functional_models
import logic_models

MAX_VALUES=500000


def read_frames(text):
    header,data=text.split('Values:',1)
    if re.search(r'Flags:\s*complex',header):raise ValueError('Expected real transient data')
    names=[line.split()[1].lower() for line in header.rsplit('Variables:',1)[1].strip().splitlines()]
    count=int(re.search(r'No\. Points:\s*(\d+)',header)[1])
    variables=int(re.search(r'No\. Variables:\s*(\d+)',header)[1])
    if not 1<=count<=50000 or variables!=len(names) or count*variables>MAX_VALUES:raise ValueError('Transient data exceeds the supported size; use a shorter duration or fewer samples')
    tokens=data.split()
    if len(tokens)!=count*(variables+1):raise ValueError('Incomplete ngspice transient data')
    frames=[]
    for k in range(count):
        row=tokens[k*(variables+1):(k+1)*(variables+1)]
        if row[0]!=str(k):raise ValueError('Invalid transient point index')
        values=dict(zip(names,map(float,row[1:])))
        for name,value in list(values.items()):
            if name.startswith('i(') and name.endswith(')'):values[name[2:-1]+'#branch']=value
        if not all(math.isfinite(v) for v in values.values()):raise ValueError('Non-finite transient measurement')
        frames.append(values)
    if 'time' not in names or any(b['time']<=a['time'] for a,b in zip(frames,frames[1:])):raise ValueError('Invalid transient time axis')
    return frames


class Trace:
    def __init__(self,circuit,options):
        if not isinstance(options,dict) or set(options)-{'duration','samples','initial','parts','switches'}:raise ValueError('Invalid transient options')
        duration=options.get('duration',.1);samples=options.get('samples',501);initial=options.get('initial',True)
        if type(duration) not in (int,float) or not math.isfinite(duration) or not 1e-9<=duration<=1000:raise ValueError('Duration must be from 1e-9 to 1000 seconds')
        if type(samples)!=int or not 2<=samples<=2001 or type(initial)!=bool:raise ValueError('Choose 2–2001 samples and a boolean initial-condition option')
        ids=options.get('parts',[p['id'] for p in circuit.parts if p['model'] not in ('pi','ground','junction')][:8])
        if not isinstance(ids,list) or not 1<=len(ids)<=8 or any(not isinstance(i,str) for i in ids) or len(set(ids))!=len(ids) or any(not isinstance(i,str) or not any(p['id']==i and p['model'] not in ('pi','ground','junction') for p in circuit.parts) for i in ids):raise ValueError('Choose 1–8 distinct measured components for the trace')
        switches=options.get('switches',{})
        if not isinstance(switches,dict) or any(type(v)!=bool or not any(p['id']==k and p['model'] in ('switch','button','closedSwitch','changeover','closedButton','dpst','dpdt',*functional_models.CONTACTS) for p in circuit.parts) for k,v in switches.items()):raise ValueError('Invalid initial switch states')
        circuit.switches.update(switches)
        for p in circuit.parts:
            if p['model'] in ('acSupply','pulseSource','clock'):
                frequency=p.get('parameters',{}).get('frequency',50 if p['model']=='acSupply' else 1000)
                if p['model']=='clock':
                    from engine import number
                    frequency=logic_models.prepare(p,number)['frequency']
                if frequency*duration>10000:raise ValueError('At most 10000 source cycles per time-domain run; shorten the duration')
        self.circuit=circuit;self.duration=duration;self.samples=samples
        circuit.analysis='transient'
        netlist,measurements=circuit.netlist();self.measurements=measurements
        self.warnings=[w for w in circuit.warnings if w['code']!='no-source' or not initial]
        step=duration/(samples-1)
        netlist=netlist.split('.control',1)[0]+f'.control\nset filetype=ascii\nset numdgt=17\ntran {step} {duration} 0 {step/4} '+('uic' if initial else '')+'\nwrite result.raw all\nquit\n.endc\n.end\n'
        from engine import executable
        command=executable()
        if not command:raise RuntimeError('The bundled ngspice runtime is missing')
        try:
            with tempfile.TemporaryDirectory(prefix='piwire-transient-') as directory:
                root=Path(directory);(root/'circuit.cir').write_text(netlist,encoding='utf-8')
                result=subprocess.run([command,'-n','-b','circuit.cir'],cwd=root,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=15,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
                raw=root/'result.raw'
                if result.returncode or not raw.is_file():raise RuntimeError('ngspice could not calculate the time domain: '+(result.stderr+result.stdout)[-1800:])
                if raw.stat().st_size>32*1024*1024:raise ValueError('Transient output exceeds 32 MiB; shorten the duration or reduce circuit size')
                self.frames=read_frames(raw.read_text(encoding='utf-8'))
        except subprocess.TimeoutExpired as error:raise RuntimeError('Time-domain calculation exceeded 15 seconds; shorten the duration or simplify the circuit') from error
        required={f'v({n})' for n in range(1,circuit.node_count)}
        required.update(line.split()[0].lower()+'#branch' for line in netlist.splitlines() if line.startswith('V'))
        if any(not required.issubset(frame) for frame in self.frames):raise RuntimeError('Incomplete time-domain circuit measurements')
        for index,part in enumerate(circuit.parts):
            if part['model']!='relay':continue
            params=circuit.prepared[part['id']];on=False
            for frame in self.frames:
                magnetic=abs(frame[f'vterminal{index}_0#branch'])*params['coilResistance']
                if magnetic>=params['pickup']*params['coilVoltage']:on=True
                elif magnetic<=params['dropout']*params['coilVoltage']:on=False
                frame[f'relay_state_{index}']=float(on)
        self.times=[f['time'] for f in self.frames]
        if self.times[-1]<duration*(1-1e-9):raise RuntimeError('ngspice did not finish the requested time interval')
        self.axis=[max(self.times[0],duration*k/(samples-1)) for k in range(samples)]
        self.series=[{'part':i,'name':circuit.label(next(p for p in circuit.parts if p['id']==i)),'voltage':[],'current':[],'power':[],'states':{}} for i in ids]
        circuit.cache='transient'
        for k in range(samples):
            snapshot=self.point(k)
            measured={m['id']:m for m in snapshot['measurements']}
            for series in self.series:
                if series['part'] not in measured:raise ValueError('Selected component has no electrical measurements')
                for quantity in ('voltage','current','power'):series[quantity].append(measured[series['part']][quantity])
                for name,value in measured[series['part']].get('device',{}).items():
                    if type(value) in (float,int):series['states'].setdefault(name,[]).append(value)

    def point(self,index):
        if type(index)!=int or not 0<=index<self.samples:raise ValueError('Transient cursor index is out of range')
        self.cursor=index
        t=self.axis[index];j=bisect.bisect_left(self.times,t)
        if j==0:values=dict(self.frames[0])
        elif j>=len(self.frames):values=dict(self.frames[-1])
        else:
            a,b=self.frames[j-1],self.frames[j];weight=(t-a['time'])/(b['time']-a['time'])
            values={key:a[key]+(b[key]-a[key])*weight for key in a}
        self.circuit._measure(values,self.measurements,self.warnings)
        return {**self.circuit.snapshot(),'time':t,'cursor':index}

    def result(self):
        return {**self.point(self.samples-1),'trace':{'time':self.axis,'series':self.series,'duration':self.duration}}
