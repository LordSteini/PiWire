"""DC operating points from ngspice; never executes user-supplied SPICE text."""
import math
import copy
import platform
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import dc_models
import extended_models
import functional_models
import logic_models
import protocol_models

PHYSICAL = {3:2,5:3,7:4,8:14,10:15,11:17,12:18,13:27,15:22,16:23,18:24,19:10,21:9,22:25,23:11,24:8,26:7,27:0,28:1,29:5,31:6,32:12,33:13,35:19,36:16,37:26,38:20,40:21}
MODELS = {'none','pi','resistor','lamp','led','diode','switch','button','closedSwitch','changeover','ground','junction','supply','battery','voltmeter','ammeter'} | set(dc_models.SPECS) | set(extended_models.SPECS) | set(functional_models.SPECS) | set(logic_models.SPECS) | set(protocol_models.SPECS)


def runtime_directory():
    system={'darwin':'macos','win32':'windows','linux':'linux'}.get(sys.platform,sys.platform)
    machine={'amd64':'x86_64','aarch64':'arm64'}.get(platform.machine().lower(),platform.machine().lower())
    base=Path(__file__).parent/'runtime'
    scoped=base/f'{system}-{machine}'
    return scoped if scoped.is_dir() else base


def executable():
    bundled=runtime_directory()/('ngspice.exe' if os.name=='nt' else 'ngspice')
    return os.environ.get('PIWIRE_NGSPICE') or (str(bundled) if bundled.is_file() else shutil.which('ngspice'))


def number(text, unit):
    if not isinstance(text,str) or len(text)>500:
        raise ValueError('Electrical value must be text of at most 500 characters')
    match = re.fullmatch(r'\s*([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?)\s*(meg|[kKmMuUnNpPµμ]?)\s*' + unit + r'?\s*', str(text))
    if not match:
        raise ValueError(f'Invalid electrical value: {text!r}')
    scale = {'':1,'k':1e3,'K':1e3,'M':1e6,'meg':1e6,'m':1e-3,'u':1e-6,'µ':1e-6,'μ':1e-6,'n':1e-9,'N':1e-9,'p':1e-12,'P':1e-12,'U':1e-6}
    value = float(match[1].replace(',','.')) * scale[match[2]]
    if not math.isfinite(value) or abs(value)>1e12:
        raise ValueError('Electrical value is out of range')
    return value


def read_raw(text):
    """Read a single real, ASCII operating-point plot produced by ngspice."""
    header, data = text.split('Values:',1)
    if re.search(r'Flags:\s*complex',header):
        raise ValueError('Expected real operating-point data')
    names = [line.split()[1].lower() for line in header.rsplit('Variables:',1)[1].strip().splitlines()]
    values = data.split()
    if len(values)!=len(names)+1 or values[0]!='0':
        raise ValueError('Incomplete ngspice operating point')
    result = dict(zip(names,map(float,values[1:])))
    for name,value in list(result.items()):
        if name.startswith('i(') and name.endswith(')'):result[name[2:-1]+'#branch']=value
    if not all(math.isfinite(v) for v in result.values()):
        raise ValueError('ngspice returned non-finite measurements')
    return result


class Circuit:
    def __init__(self, data):
        if not isinstance(data,dict) or type(data.get('version'))!=int or data.get('version')!=1 or not isinstance(data.get('parts'),list) or len(data['parts'])>200:
            raise ValueError('Invalid simulation circuit')
        self.parts=copy.deepcopy(data['parts'])
        self.node_count=data.get('nodeCount')
        if type(self.node_count)!=int or not 1<=self.node_count<=8001:
            raise ValueError('Invalid electrical node count')
        ids=set()
        for part in self.parts:
            if not isinstance(part,dict) or not isinstance(part.get('id'),str) or not 0<len(part['id'])<=200 or part['id'] in ids or not isinstance(part.get('model'),str) or part.get('model') not in MODELS:
                raise ValueError('Invalid simulation component')
            ids.add(part['id'])
            if not isinstance(part.get('nodes'),list) or len(part['nodes'])>40 or any(type(n)!=int or not 0<=n<self.node_count for n in part['nodes']):
                raise ValueError('Invalid terminal')
            expected={'pi':None,'ground':1,'junction':1,'none':None,'changeover':3}.get(part['model'],dc_models.TERMINALS.get(part['model'],extended_models.TERMINALS.get(part['model'],functional_models.TERMINALS.get(part['model'],logic_models.TERMINALS.get(part['model'],protocol_models.TERMINALS.get(part['model'],2))))))
            if expected is not None and len(part['nodes'])!=expected:
                raise ValueError('Incorrect model terminal count')
            if part['model']=='pi':
                pins=part.get('pins')
                if not isinstance(pins,list) or not pins or len(pins)!=len(part['nodes']) or any(type(p)!=int or not 1<=p<=40 for p in pins) or len(set(pins))!=len(pins):
                    raise ValueError('Invalid physical header pins')
            params=part.get('parameters',{})
            if not isinstance(params,dict) or len(params)>32 or any(not isinstance(k,str) or type(v) not in (int,float) or not math.isfinite(v) for k,v in params.items()):
                raise ValueError('Invalid component parameters')
        if sum(p['model']=='pi' for p in self.parts)>1:
            raise ValueError('Only one Raspberry Pi is supported')
        self.gpio={};self.switches={};self.values={};self.measurements=[];self.warnings=[];self.cache=None
        self.references=self.reference_nodes();self.analysis='dc';self.model_state={};self.logic_state={};self.indices={p['id']:i for i,p in enumerate(self.parts)};self.bus=protocol_models.Bus(self)

    @staticmethod
    def label(part):
        return part.get('name') if isinstance(part.get('name'),str) and part['name'] else part['id']

    def reference_nodes(self):
        """One numerical reference per disconnected island; never join wire nets."""
        parent={n:n for part in self.parts for n in part['nodes']};parent[0]=0
        def find(n):
            while parent[n]!=n:
                parent[n]=parent[parent[n]];n=parent[n]
            return n
        def join(a,b):parent[find(a)]=find(b)
        for part in self.parts:
            if part['model'] in ('none','ground','junction','connector'):continue
            if part['model'] in ('transformer','vcvs','vccs','ccvs','cccs'):
                join(part['nodes'][0],part['nodes'][1]);join(part['nodes'][2],part['nodes'][3]);continue
            ns=part['nodes']
            for n in ns[1:]:join(ns[0],n)
            if part['model']=='pi':join(ns[0],0)
        groups={}
        for n in parent:groups.setdefault(find(n),[]).append(n)
        result=[]
        for group,nodes in groups.items():
            if find(0)==group:continue
            source=next((p for p in self.parts if p['model'] in ('battery','supply','currentSource','acSupply','pulseSource','clock') and p['nodes'][1] in nodes),None)
            result.append({'node':source['nodes'][1] if source else min(nodes),'part':source['id'] if source else None})
        return result

    def preflight(self):
        unsupported=[self.label(p) for p in self.parts if p['model']=='none']
        if unsupported:raise ValueError('No simulation model for: '+', '.join(unsupported)+'. No partial calculation was performed.')
        values={}
        for part in self.parts:
            model=part['model']
            try:
                if model in protocol_models.SPECS:
                    values[part['id']]=protocol_models.prepare(part,number)
                elif model in logic_models.SPECS:
                    values[part['id']]=logic_models.prepare(part,number)
                elif model in functional_models.SPECS:
                    values[part['id']]=functional_models.prepare(part,number)
                elif model in extended_models.SPECS:
                    values[part['id']]=extended_models.prepare(part,number)
                elif model in dc_models.SPECS:
                    values[part['id']]=dc_models.prepare(part,number)
                elif model=='resistor':
                    value=number(part.get('value'),r'(?:Ω|ohm|Ohm)')
                    if value<=0:raise ValueError('Resistance must be positive')
                    values[part['id']]=value
                elif model in ('battery','supply','lamp'):
                    value=number(part.get('value'),'V')
                    if model in ('battery','supply') and part['nodes'][0]==part['nodes'][1]:
                        raise ValueError('The source terminals are shorted together')
                    if model=='battery' and not 0<=part.get('parameters',{}).get('internalResistance',.05)<=1e6:raise ValueError('Internal resistance must be from 0 to 1000000 ohms')
                    if model=='supply' and not .000001<=part.get('parameters',{}).get('currentLimit',1)<=1e6:raise ValueError('Invalid source current limit')
                    if model=='lamp':
                        power=part.get('parameters',{}).get('ratedPower',1)
                        if not .001<=power<=100000 or value<=0:raise ValueError('Lamp needs a positive rated voltage and rated power from 0.001 to 100000 W')
                        value=value*value/power
                    values[part['id']]=value
            except ValueError as error:
                raise ValueError(f'{self.label(part)}: {error}') from error
        return values

    def netlist(self):
        values=self.preflight();self.prepared=values
        lines=['PiWire DC simulation','.options rshunt=1e12'];measurements=[]
        self.warnings=[]
        for i,reference in enumerate(self.references):
            lines.append(f'Vreference{i} {reference["node"]} 0 0')
            self.warnings.append({'code':'automatic-reference',**reference})
        if not any(p['model'] in ('pi','battery','supply','currentSource','acSupply','pulseSource','opamp','photodiode') or p['model'] in logic_models.SPECS for p in self.parts):self.warnings.append({'code':'no-source'})
        for i,part in enumerate(self.parts):
            model=part['model'];ns=part['nodes'];a=ns[0] if ns else 0;b=ns[1] if len(ns)>1 else 0
            if model=='pi':
                for physical,n in zip(part['pins'],ns):
                    if physical in (1,17,2,4):
                        voltage=3.3 if physical in (1,17) else 5
                        lines += [f'Vrail{physical} rail{physical} 0 {voltage}',f'Rrail{physical} rail{physical} {n} 0.05']
                    elif physical in PHYSICAL:
                        gpio=PHYSICAL[physical];state=self.gpio.get(gpio,{'mode':'in','pull':'off','value':0})
                        if state['mode']=='out':lines += [f'Vgpio{gpio} gpio{gpio} 0 {3.3*state["value"]}',f'Rgpio{gpio} gpio{gpio} {n} 50']
                        elif state['pull']!='off':lines += [f'Vpull{gpio} pull{gpio} 0 {3.3 if state["pull"]=="up" else 0}',f'Rpull{gpio} pull{gpio} {n} 50000']
                continue
            if model in ('ground','junction'):continue
            if model in protocol_models.SPECS:
                device,probes,main=protocol_models.netlist(part,i,values[part['id']],self.bus.get(part));lines.extend(device)
                measurements.append((part,probes,ns[main[0]],ns[main[1]],main))
                continue
            if model in logic_models.SPECS:
                device,probes,main=logic_models.netlist(part,i,values[part['id']],self.logic_state.get(part['id']),self.analysis=='transient');lines.extend(device)
                measurements.append((part,probes,ns[main[0]],0 if main[1]<0 else ns[main[1]],main))
                continue
            if model in functional_models.SPECS:
                device,probes,main=functional_models.netlist(part,i,values[part['id']],self.switches.get(part['id'],False),self.analysis=='transient',self.model_state.get(part['id'],False));lines.extend(device)
                measurements.append((part,probes,ns[main[0]],0 if main[1]<0 else ns[main[1]],main))
                continue
            if model in extended_models.SPECS:
                device,probes,main=extended_models.netlist(part,i,values[part['id']],self.switches.get(part['id'],False));lines.extend(device)
                measurements.append((part,probes,ns[main[0]],ns[main[1]],main))
                continue
            if model in dc_models.SPECS:
                device,probes,main=dc_models.netlist(part,i,values[part['id']]);lines.extend(device)
                measurements.append((part,probes,ns[main[0]],ns[main[1]],main))
                continue
            probe=f'Vprobe{i}';internal=f'm{i}'
            lines.append(f'{probe} {a} {internal} 0')
            if model in ('resistor','lamp'):lines.append(f'Rpart{i} {internal} {b} {values[part["id"]]}')
            elif model in ('switch','button','closedSwitch','changeover'):
                closed=self.switches.get(part['id'],False)
                if model=='closedSwitch':closed=not closed
                if model=='changeover':lines += [f'Rno{i} {internal} {b} {0.1 if closed else 1e12}',f'Rnc{i} {internal} {ns[2]} {1e12 if closed else 0.1}']
                else:lines.append(f'Rswitch{i} {internal} {b} {0.1 if closed else 1e12}')
            elif model in ('supply','battery'):
                if model=='battery':lines += [f'Vpart{i} source{i} {b} {values[part["id"]]}',f'Rsource{i} {internal} source{i} {max(1e-6,part.get("parameters",{}).get("internalResistance",.05))}']
                else:
                    limit=part.get('parameters',{}).get('currentLimit',1)
                    lines += [f'Bsource{i} source{i} {b} V={values[part["id"]]}+(i({probe})>=0?1:-1)*max(0,abs(i({probe}))-{limit})*1e6',f'Rsource{i} {internal} source{i} .05']
            elif model=='voltmeter':lines.append(f'Rmeter{i} {internal} {b} 1e12')
            elif model=='ammeter':lines.append(f'Rmeter{i} {internal} {b} 0.001')
            elif model in ('led','diode'):
                saturation=1e-20 if model=='led' else 2.52e-9
                lines += [f'Dpart{i} {internal} {b} model{i}',f'.model model{i} D(Is={saturation} N={2 if model=="led" else 1.75} Rs=2)']
            measurements.append((part,[(probe.lower(),a),(None,b)],a,b,(0,1)))
        for n in range(1,self.node_count):lines.append(f'Rleak{n} {n} 0 1e12')
        lines += ['Vdummy dummy 0 0','Rdummy dummy 0 1e12','.control','set filetype=ascii','set no_mem_check','op','write result.raw all','quit','.endc','.end']
        return '\n'.join(lines)+'\n',measurements

    def solve(self):
        try:return self._solve()
        except Exception:
            # Never keep measurements from a different switch/GPIO state after failure.
            self.values={};self.measurements=[];self.warnings=[];self.cache=None
            raise

    def _solve(self,settle=0):
        if self.analysis!='transient':
            for part in self.parts:
                if part['model'] in protocol_models.SPECS:self.bus.refresh(part)
        previous_warnings=self.warnings
        netlist,measurements=self.netlist()
        if self.cache==netlist:
            if any(p['model'] in protocol_models.SPECS for p in self.parts):
                self._measure(self.values,measurements,self.warnings);return self.snapshot()
            self.warnings=previous_warnings
            return self.snapshot()
        command=executable()
        if not command:raise RuntimeError('The bundled ngspice runtime is missing. Reinstall the complete PiWire package.')
        try:
            with tempfile.TemporaryDirectory(prefix='piwire-spice-') as directory:
                path=Path(directory);(path/'circuit.cir').write_text(netlist,encoding='utf-8')
                completed=subprocess.run([command,'-n','-b','circuit.cir'],cwd=path,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=5,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
                raw=path/'result.raw'
                if completed.returncode or not raw.is_file():
                    raise RuntimeError('ngspice could not solve this circuit: '+(completed.stderr+completed.stdout)[-1800:])
                values=read_raw(raw.read_text(encoding='utf-8'))
        except subprocess.TimeoutExpired as error:
            raise RuntimeError('Circuit calculation exceeded 5 seconds. Check connections and component values.') from error
        # Missing values are an error, never a plausible-looking zero reading.
        required={f'v({n})' for n in range(1,self.node_count)}
        required.update(line.split()[0].lower()+'#branch' for line in netlist.splitlines() if line.startswith('V'))
        if not required.issubset(values):raise RuntimeError('ngspice returned incomplete circuit measurements')
        self._measure(values,measurements,self.warnings)
        if self.analysis!='transient' and logic_models.advance(self):
            if settle>=32:raise RuntimeError('Sequential logic did not settle after 32 updates; check feedback connections')
            self.cache=None;return self._solve(settle+1)
        self.cache=netlist
        return self.snapshot()

    def _measure(self,values,measurements,warnings):
        self.warnings=list(warnings)
        self.values=values;self.measurements=[]
        for part,probes,a,b,main in measurements:
            primary=main[0]
            currents=[self.values[probe+'#branch'] if probe else -self.values[probes[0][0]+'#branch'] for probe,node in probes]
            voltage=self.voltage(a)-self.voltage(b);current=currents[primary]
            power=sum(self.voltage(node)*amp for (_,node),amp in zip(probes,currents)) if part['model'] in dc_models.SPECS or part['model'] in extended_models.SPECS or part['model'] in functional_models.SPECS or part['model'] in logic_models.SPECS or part['model'] in protocol_models.SPECS else voltage*current
            measurement={'id':part['id'],'model':part['model'],'voltage':voltage,'current':current,'power':power}
            if part['model'] in dc_models.SPECS or part['model'] in extended_models.SPECS or part['model'] in functional_models.SPECS or part['model'] in logic_models.SPECS or part['model'] in protocol_models.SPECS:
                labels=protocol_models.LABELS.get(part['model']) or logic_models.LABELS.get(part['model']) or functional_models.LABELS.get(part['model']) or extended_models.LABELS.get(part['model']) or {'pot':['1','2','W'],'npn':['B','C','E'],'pnp':['B','C','E'],'mosfet':['G','D','S'],'pmosfet':['G','D','S'],'njfet':['G','D','S'],'pjfet':['G','D','S'],'bridge':['AC1','AC2','+','−']}.get(part['model'],['+','−'] if part['model']=='currentSource' else ['A','K'] if part['model'] in ('zener','schottky') else ['1','2'])
                measurement['voltageTerminals']=[labels[main[0]],'0 V' if main[1]<0 else labels[main[1]]]
                measurement['currentTerminal']=labels[primary]
                measurement['terminals']=[{'label':label,'voltage':self.voltage(node),'current':amp} for label,(_,node),amp in zip(labels,probes,currents)]
            if not all(math.isfinite(x) for x in (voltage,current,power)):raise RuntimeError('Non-finite circuit measurement')
            if part['model']=='lamp':
                rating=part.get('parameters',{}).get('ratedPower',1)
                measurement['brightness']=min(1,max(0,power/rating)) if power>1e-8 else 0
                if power>rating*1.05:self.warnings.append({'code':'lamp-overload','part':part['id']})
            model=part['model']
            if model in functional_models.SPECS:
                params=self.prepared[part['id']];index=self.indices[part['id']];state={}
                if model=='motor':state={'speed':values.get(f'v(speed{index})',0),'rpm':values.get(f'v(speed{index})',0)*60/(2*math.pi),'torque':params['torqueConstant']*current}
                elif model=='servo':
                    filtered=values.get(f'v(filter{index})',0)-self.voltage(part['nodes'][1]);duty=filtered/params['controlVoltage']
                    state={'angle':max(0,min(180,(duty-.05)*3600)),'signalValid':.04<=duty<=.11,'powered':voltage>1}
                elif model=='relay':
                    magnetic=abs(currents[0])*params['coilResistance'];old=self.model_state.get(part['id'],False)
                    on=True if magnetic>=params['pickup']*params['coilVoltage'] else False if magnetic<=params['dropout']*params['coilVoltage'] else old
                    if self.analysis=='transient':on=values.get(f'relay_state_{index}',int(on))>=.5
                    else:self.model_state[part['id']]=on
                    state={'energized':on}
                elif model=='fuse':
                    state={'blown':self.analysis=='transient' and values.get(f'v(heat{index})',0)>=1}
                    if state['blown']:self.warnings.append({'code':'fuse-blown','part':part['id']})
                    elif abs(current)>params['value']*1.01:self.warnings.append({'code':'fuse-overload','part':part['id']})
                elif model in ('thyristor','triac'):
                    state={'latched':abs(currents[1] if model=='triac' else current)>params['holdingCurrent']}
                    if self.analysis!='transient':self.model_state[part['id']]=state['latched']
                elif model=='buzzer':state={'active':voltage>=params['threshold']}
                elif model=='rgbLed':state={'channels':[min(1,max(0,amp/.008)) for amp in currents[:3]]}
                elif model=='sevenSegment':state={'segments':[amp>.00001 for amp in currents[:8]]}
                if state:measurement['device']=state
            if model in protocol_models.SPECS:measurement['device']=self.bus.device(part)
            if model in logic_models.SPECS:
                params=self.prepared[part['id']]
                measurement['device']={'outputs':[(self.voltage(part['nodes'][k])-self.voltage(part['nodes'][1]) if model=='clock' else self.voltage(part['nodes'][k]))>params.get('threshold',params['logicVoltage']/2) for k in logic_models.OUTPUTS[model]]}
                if model=='counter':measurement['device']['count']=sum((1<<k) for k,b in enumerate(measurement['device']['outputs']) if b)
                if model=='srLatch' and all(self.voltage(n)>params['threshold'] for n in part['nodes'][:2]):self.warnings.append({'code':'logic-conflict','part':part['id']})
            if model in ('capacitor','elco'):
                rating=part.get('parameters',{}).get('ratedVoltage',16 if model=='elco' else 50)
                if abs(voltage)>rating:self.warnings.append({'code':'voltage-overload','part':part['id']})
                if model=='elco' and voltage<-.1:self.warnings.append({'code':'reverse-polarity','part':part['id']})
            self.measurements.append(measurement)
            if part['model']=='led' and (current>0.02 or voltage < -5):self.warnings.append({'code':'overload','part':part['id']})
            if part['model']=='resistor' and abs(power)>0.25:self.warnings.append({'code':'overload','part':part['id']})
        for gpio,state in self.gpio.items():
            if state['mode']=='out' and abs(self.values.get(f'vgpio{gpio}#branch',0))>0.016:self.warnings.append({'code':'gpio-overload','gpio':gpio})

    def voltage(self,node):return 0.0 if node==0 else self.values.get(f'v({node})',0.0)

    def snapshot(self):
        inputs={str(pin):(state['value']>=.5 if state['mode']=='out' else state['pull']=='up') for pin,state in self.gpio.items()}
        for part in self.parts:
            if part['model']=='pi':
                for pin,node in zip(part['pins'],part['nodes']):
                    if pin in PHYSICAL:inputs[str(PHYSICAL[pin])]=self.voltage(node)>=1.65
        visible={}
        for part in self.parts:
            if part['model']=='pi':visible.update({PHYSICAL[p]:n for p,n in zip(part['pins'],part['nodes']) if p in PHYSICAL})
        rows=[]
        for pin in sorted(set(visible)|set(self.gpio)):
            state=self.gpio.get(pin,{'mode':'in','pull':'off','value':0})
            voltage=self.voltage(visible[pin]) if pin in visible else 3.3*state['value'] if state['mode']=='out' else 3.3 if state['pull']=='up' else 0
            rows.append({'bcm':pin,'physical':next(p for p,bcm in PHYSICAL.items() if bcm==pin),'mode':state['mode'],'pull':state['pull'],'voltage':voltage,'high':voltage>=1.65,'dutyCycle':state['value'] if state['mode']=='out' else None})
        return {'gpio':rows,'measurements':self.measurements,'inputs':inputs,'warnings':self.warnings,
                'nodes':{str(n):self.voltage(n) for n in range(self.node_count)} if self.cache is not None else {},'switches':dict(self.switches),'references':self.references}

    def gpio_request(self,request):
        if request.get('op')=='bus':return self.bus.transfer(request)
        pin=request.get('pin')
        if type(pin)!=int or pin not in PHYSICAL.values():raise ValueError('Unknown BCM GPIO')
        if not any(p['model']=='pi' for p in self.parts):raise ValueError('GPIO code requires a Raspberry Pi in the circuit')
        state=self.gpio.setdefault(pin,{'mode':'in','pull':'off','value':0})
        if request['op']=='configure':
            if request.get('mode') not in ('in','out') or request.get('pull','off') not in ('up','down','off'):raise ValueError('Invalid GPIO configuration')
            state.update(mode=request['mode'],pull=request.get('pull','off'))
        elif request['op']=='write':
            value=request.get('value')
            if state['mode']!='out' or not isinstance(value,(int,float)) or not math.isfinite(value) or not 0<=value<=1:raise ValueError('Invalid output write')
            state['value']=value
        elif request['op']!='read':raise ValueError('Unknown GPIO request')
        return self.solve()['inputs']
