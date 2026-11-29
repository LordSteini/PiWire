"""DC operating points from ngspice; never executes user-supplied SPICE text."""
import math
import platform
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

PHYSICAL = {3:2,5:3,7:4,8:14,10:15,11:17,12:18,13:27,15:22,16:23,18:24,19:10,21:9,22:25,23:11,24:8,26:7,27:0,28:1,29:5,31:6,32:12,33:13,35:19,36:16,37:26,38:20,40:21}
MODELS = {'none','pi','resistor','led','diode','switch','button','closedSwitch','changeover','ground','junction','supply','battery','voltmeter','ammeter'}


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
        if data.get('version')!=1 or not isinstance(data.get('parts'),list) or len(data['parts'])>200:
            raise ValueError('Invalid simulation circuit')
        self.parts=data['parts']
        self.node_count=data.get('nodeCount')
        if not isinstance(self.node_count,int) or not 1<=self.node_count<=8001:
            raise ValueError('Invalid electrical node count')
        ids=set()
        for part in self.parts:
            if not isinstance(part.get('id'),str) or part['id'] in ids or part.get('model') not in MODELS:
                raise ValueError('Invalid simulation component')
            ids.add(part['id'])
            if not isinstance(part.get('nodes'),list) or any(type(n)!=int or not 0<=n<self.node_count for n in part['nodes']):
                raise ValueError('Invalid terminal')
            expected={'pi':None,'ground':1,'junction':1,'none':None,'changeover':3}.get(part['model'],2)
            if expected is not None and len(part['nodes'])!=expected:
                raise ValueError('Incorrect model terminal count')
            if part['model']=='pi' and (len(part.get('pins',[]))!=len(part['nodes']) or any(type(p)!=int or not 1<=p<=40 for p in part['pins'])):
                raise ValueError('Invalid physical header pins')
        if sum(p['model']=='pi' for p in self.parts)>1:
            raise ValueError('Only one Raspberry Pi is supported')
        self.gpio={}
        self.switches={}
        self.values={}
        self.measurements=[]
        self.warnings=[]
        self.cache=None

    def netlist(self):
        lines=['PiWire DC simulation','.options rshunt=1e12']
        measurements=[]
        self.warnings=[]
        for i,part in enumerate(self.parts):
            model=part['model']; ns=part['nodes']; a=ns[0] if ns else 0; b=ns[1] if len(ns)>1 else 0
            if model=='pi':
                for physical,n in zip(part['pins'],ns):
                    if physical in (1,17,2,4):
                        voltage=3.3 if physical in (1,17) else 5
                        lines += [f'Vrail{physical} rail{physical} 0 {voltage}',f'Rrail{physical} rail{physical} {n} 0.05']
                    elif physical in PHYSICAL:
                        gpio=PHYSICAL[physical]; state=self.gpio.get(gpio,{'mode':'in','pull':'off','value':0})
                        if state['mode']=='out':
                            lines += [f'Vgpio{gpio} gpio{gpio} 0 {3.3*state["value"]}',f'Rgpio{gpio} gpio{gpio} {n} 50']
                        elif state['pull']!='off':
                            lines += [f'Vpull{gpio} pull{gpio} 0 {3.3 if state["pull"]=="up" else 0}',f'Rpull{gpio} pull{gpio} {n} 50000']
                continue
            if model in ('ground','junction'):continue
            if model=='none':
                self.warnings.append({'code':'unsupported','part':part['id']});continue
            # Zero-volt series source measures each component's branch current.
            probe=f'Vprobe{i}'; internal=f'm{i}'
            lines.append(f'{probe} {a} {internal} 0')
            if model=='resistor':
                value=number(part['value'],r'(?:Ω|ohm|Ohm)')
                if value<=0:raise ValueError('Resistance must be positive')
                lines.append(f'Rpart{i} {internal} {b} {value}')
            elif model in ('switch','button','closedSwitch','changeover'):
                closed=self.switches.get(part['id'],False)
                if model=='closedSwitch':closed=not closed
                if model=='changeover':
                    lines += [f'Rno{i} {internal} {b} {0.1 if closed else 1e12}',f'Rnc{i} {internal} {ns[2]} {1e12 if closed else 0.1}']
                else:lines.append(f'Rswitch{i} {internal} {b} {0.1 if closed else 1e12}')
            elif model in ('supply','battery'):
                voltage=number(part['value'],'V')
                lines += [f'Vpart{i} source{i} {b} {voltage}',f'Rsource{i} {internal} source{i} 0.05']
            elif model=='voltmeter':lines.append(f'Rmeter{i} {internal} {b} 1e12')
            elif model=='ammeter':lines.append(f'Rmeter{i} {internal} {b} 0.001')
            elif model in ('led','diode'):
                # Generic illustrative models, not manufacturer SPICE models.
                saturation=1e-20 if model=='led' else 2.52e-9
                lines += [f'Dpart{i} {internal} {b} model{i}',f'.model model{i} D(Is={saturation} N={2 if model=="led" else 1.75} Rs=2)']
            measurements.append((part,probe.lower(),a,b))
        for n in range(1,self.node_count):lines.append(f'Rleak{n} {n} 0 1e12')
        # A dummy load also makes empty and ground-only drawings valid circuits.
        lines += ['Vdummy dummy 0 0','Rdummy dummy 0 1e12','.control','set filetype=ascii','set no_mem_check','op','write result.raw all','quit','.endc','.end']
        return '\n'.join(lines)+'\n',measurements

    def solve(self):
        previous_warnings=self.warnings
        netlist,measurements=self.netlist()
        if self.cache==netlist:
            self.warnings=previous_warnings
            return self.snapshot()
        command=executable()
        if not command:raise RuntimeError('The bundled ngspice runtime is missing. Reinstall the complete PiWire package.')
        with tempfile.TemporaryDirectory(prefix='piwire-spice-') as directory:
            path=Path(directory);(path/'circuit.cir').write_text(netlist)
            completed=subprocess.run([command,'-n','-b','circuit.cir'],cwd=path,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=5,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            raw=path/'result.raw'
            if completed.returncode or not raw.is_file():
                raise RuntimeError(f'ngspice could not solve this circuit (exit {completed.returncode & 0xffffffff:#x}): '+(completed.stderr+completed.stdout)[-1800:])
            self.values=read_raw(raw.read_text())
        self.measurements=[]
        for part,probe,a,b in measurements:
            voltage=self.voltage(a)-self.voltage(b);current=self.values.get(probe+'#branch',0)
            power=voltage*current
            self.measurements.append({'id':part['id'],'voltage':voltage,'current':current,'power':power})
            if part['model']=='led' and (current>0.02 or voltage < -5):self.warnings.append({'code':'overload','part':part['id']})
            if part['model']=='resistor' and abs(power)>0.25:self.warnings.append({'code':'overload','part':part['id']})
        for gpio,state in self.gpio.items():
            if state['mode']=='out' and abs(self.values.get(f'vgpio{gpio}#branch',0))>0.016:
                self.warnings.append({'code':'gpio-overload','gpio':gpio})
        self.cache=netlist
        return self.snapshot()

    def voltage(self,node):return 0.0 if node==0 else self.values.get(f'v({node})',0.0)

    def snapshot(self):
        inputs={str(pin):(state['value']>=.5 if state['mode']=='out' else state['pull']=='up') for pin,state in self.gpio.items()}
        for part in self.parts:
            if part['model']=='pi':
                for pin,node in zip(part['pins'],part['nodes']):
                    if pin in PHYSICAL:inputs[str(PHYSICAL[pin])]=self.voltage(node)>=1.65
        gpio_rows=[]
        visible={}
        for part in self.parts:
            if part['model']=='pi':visible.update({PHYSICAL[p]:n for p,n in zip(part['pins'],part['nodes']) if p in PHYSICAL})
        for pin in sorted(set(visible)|set(self.gpio)):
            state=self.gpio.get(pin,{'mode':'in','pull':'off','value':0})
            voltage=self.voltage(visible[pin]) if pin in visible else 3.3*state['value'] if state['mode']=='out' else 3.3 if state['pull']=='up' else 0
            gpio_rows.append({'bcm':pin,'physical':next(p for p,bcm in PHYSICAL.items() if bcm==pin),'mode':state['mode'],'pull':state['pull'],'voltage':voltage,'high':voltage>=1.65,'dutyCycle':state['value'] if state['mode']=='out' else None})
        return {'gpio':gpio_rows,'measurements':self.measurements,'inputs':inputs,'warnings':self.warnings,
                'nodes':{str(n):self.voltage(n) for n in range(self.node_count)},'switches':dict(self.switches)}

    def gpio_request(self,request):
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
