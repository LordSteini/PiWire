"""Additional generic DC devices. Names on symbols never select vendor models."""
import math

# Defaults and ranges are duplicated in the editor schema; regression tests compare them.
SPECS = {
    'pot': {'position': (50, 0, 100)},
    'rheostat': {},
    'ldr': {'illuminance': (100, 0, 1000000), 'gamma': (.7, .1, 2), 'darkResistance': (10000000, 1, 1e12)},
    'ntc': {'temperature': (25, -273.15, 1000), 'beta': (3950, 1, 100000)},
    'ptc': {'temperature': (25, -273.15, 1000), 'alpha': (.00385, .000001, .1)},
    'zener': {}, 'schottky': {}, 'bridge': {},
    'npn': {'gain': (100, 1, 10000)}, 'pnp': {'gain': (100, 1, 10000)},
    'mosfet': {'threshold': (2, .01, 100), 'transconductance': (.02, .000001, 100)},
    'pmosfet': {'threshold': (2, .01, 100), 'transconductance': (.02, .000001, 100)},
    'njfet': {'pinchOff': (2, .01, 100), 'transconductance': (.001, .000001, 100)},
    'pjfet': {'pinchOff': (2, .01, 100), 'transconductance': (.001, .000001, 100)},
    'currentSource': {},
}
TERMINALS = {kind: 3 if kind in ('pot','npn','pnp','mosfet','pmosfet','njfet','pjfet') else 4 if kind=='bridge' else 2 for kind in SPECS}


def prepare(part, number):
    model=part['model'];schema=SPECS[model];params=part.get('parameters',{})
    if set(params)-set(schema):raise ValueError('Unknown model parameter')
    p={key:params.get(key,spec[0]) for key,spec in schema.items()}
    for key,(_,low,high) in schema.items():
        if type(p[key]) not in (int,float) or not math.isfinite(p[key]) or not low<=p[key]<=high:
            raise ValueError(f'Parameter {key} must be from {low} to {high}')
    if model in ('pot','rheostat','ldr','ntc','ptc'):
        resistance=number(part.get('value'),r'(?:Ω|ohm|Ohm)')
        if resistance<=0:raise ValueError('Resistance must be positive')
        if model=='ldr':resistance=min(p['darkResistance'],resistance*(100/max(p['illuminance'],1e-12))**p['gamma'])
        elif model=='ntc':
            if p['temperature']<=-273.15:raise ValueError('Temperature must exceed absolute zero')
            exponent=p['beta']*(1/(p['temperature']+273.15)-1/298.15)
            if not -700<exponent<700:raise ValueError('Thermistor resistance is out of range')
            resistance*=math.exp(exponent)
        elif model=='ptc':resistance*=1+p['alpha']*(p['temperature']-25)
        if not math.isfinite(resistance) or not 1e-9<=resistance<=1e12:raise ValueError('Effective resistance must be from 1e-9 to 1e12 ohms')
        p['resistance']=resistance
    elif model=='zener':
        p['breakdown']=number(part.get('value'),'V')
        if p['breakdown']<=0:raise ValueError('Breakdown voltage must be positive')
    elif model=='currentSource':p['current']=number(part.get('value'),'A')
    return p


def netlist(part,index,p):
    """Probe every terminal; return main branch indices for legacy V/I display."""
    model=part['model'];ns=part['nodes'];lines=[];probes=[];internal=[]
    for k,node in enumerate(ns):
        probe=f'Vterminal{index}_{k}';inside=f't{index}_{k}'
        lines.append(f'{probe} {node} {inside} 0');probes.append((probe.lower(),node));internal.append(inside)
    a,b=internal[:2];main=(0,1)
    if model in ('rheostat','ldr','ntc','ptc'):lines.append(f'Rpart{index} {a} {b} {p["resistance"]}')
    elif model=='pot':
        w=internal[2];r=p['resistance'];position=p['position']/100
        # A tiny contact resistance avoids an ideal-source loop at the end stops.
        lines += [f'Rupper{index} {a} {w} {max(.001,r*position)}',f'Rlower{index} {w} {b} {max(.001,r*(1-position))}']
    elif model in ('schottky','zener'):
        params='Is=1e-7 N=1.05 Rs=1' if model=='schottky' else f'Is=2.52e-9 N=1.75 Rs=2 BV={p["breakdown"]} IBV=.001'
        lines += [f'Dpart{index} {a} {b} model{index}',f'.model model{index} D({params})']
    elif model=='bridge':
        ac1,ac2,plus,minus=internal;main=(2,3)
        lines += [f'Dbridge{index}a {ac1} {plus} model{index}',f'Dbridge{index}b {ac2} {plus} model{index}',f'Dbridge{index}c {minus} {ac1} model{index}',f'Dbridge{index}d {minus} {ac2} model{index}',f'.model model{index} D(Is=2.52e-9 N=1.75 Rs=2)']
    elif model in ('npn','pnp'):
        base,collector,emitter=internal;main=(1,2)
        lines += [f'Qpart{index} {collector} {base} {emitter} model{index}',f'.model model{index} {model.upper()}(Is=1e-14 BF={p["gain"]} VAF=100)']
    elif model in ('mosfet','pmosfet'):
        gate,drain,source=internal;main=(1,2);sign=-1 if model=='pmosfet' else 1
        lines += [f'Mpart{index} {drain} {gate} {source} {source} model{index} W=1u L=1u',f'.model model{index} {"PMOS" if sign<0 else "NMOS"}(LEVEL=1 VTO={sign*p["threshold"]} KP={p["transconductance"]} LAMBDA=.01)']
    elif model in ('njfet','pjfet'):
        gate,drain,source=internal;main=(1,2)
        lines += [f'Jpart{index} {drain} {gate} {source} model{index}',f'.model model{index} {"PJF" if model=="pjfet" else "NJF"}(VTO={-p["pinchOff"]} BETA={p["transconductance"]} LAMBDA=.01)']
    elif model=='currentSource':lines.append(f'Ipart{index} {b} {a} {p["current"]}')
    return lines,probes,main
