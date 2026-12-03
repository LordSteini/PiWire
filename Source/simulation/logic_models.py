"""Generic virtual-rail logic: native transient latches and GPIO-driven DC state."""
import math

PINS={
 'and':['A','B','Y'],'or':['A','B','Y'],'not':['A','Y'],'nand':['A','B','Y'],'nor':['A','B','Y'],'xor':['A','B','Y'],'xnor':['A','B','Y'],
 'schmitt':['A','Y'],'tristate':['A','EN','Y'],'dff':['D','CLK','Q','/Q'],'jkff':['J','K','CLK','Q','/Q'],'srLatch':['S','R','Q','/Q'],
 'counter':['CLK','RESET','Q0','Q1','Q2','Q3'],'mux':['D0','D1','SEL','Y'],'demux':['D','SEL','Y0','Y1'],'decoder':['A0','A1','Y0','Y1','Y2','Y3'],'clock':['OUT','GND'],
}
OUTPUTS={'and':[2],'or':[2],'not':[1],'nand':[2],'nor':[2],'xor':[2],'xnor':[2],'schmitt':[1],'tristate':[2],'dff':[2,3],'jkff':[3,4],'srLatch':[2,3],'counter':[2,3,4,5],'mux':[3],'demux':[2,3],'decoder':[2,3,4,5],'clock':[0]}
STATEFUL={'schmitt','dff','jkff','srLatch','counter'}
SPECS={k:{'logicVoltage':(3.3,.1,100),'threshold':(1.65,.01,100),'outputResistance':(50,.001,1e6)} for k in PINS}
for k in STATEFUL:SPECS[k]['initialState']=(1 if k=='schmitt' else 0,0,15 if k=='counter' else 1)
SPECS['schmitt'].update(lowThreshold=(.8,0,100),highThreshold=(2,0,100))
SPECS['clock']={'logicVoltage':(3.3,.1,100),'outputResistance':(50,.001,1e6),'dutyCycle':(50,0,100),'delay':(0,0,1000)}
TERMINALS={k:len(v) for k,v in PINS.items()}
LABELS=PINS


def prepare(part,number):
    model=part['model'];schema=SPECS[model];params=part.get('parameters',{})
    if set(params)-set(schema):raise ValueError('Unknown logic parameter')
    p={k:params.get(k,s[0]) for k,s in schema.items()}
    for k,(_,low,high) in schema.items():
        if type(p[k]) not in (int,float) or not math.isfinite(p[k]) or not low<=p[k]<=high:raise ValueError(f'Parameter {k} must be from {low} to {high}')
    if 'threshold' in p and not p['threshold']<p['logicVoltage']:raise ValueError('Logic threshold must be below the high output level')
    if 'initialState' in p and p['initialState']!=int(p['initialState']):raise ValueError('Initial logic state must be an integer')
    if model=='schmitt' and not p['lowThreshold']<p['highThreshold']<p['logicVoltage']:raise ValueError('Schmitt thresholds must be ordered below the high output level')
    if model=='clock':
        p['frequency']=number(part.get('value'),'Hz')
        if not 1e-6<=p['frequency']<=1e9:raise ValueError('Clock frequency must be from 1e-6 to 1e9 Hz')
    return p


def netlist(part,index,p,state=None,transient=False):
    model=part['model'];ns=part['nodes'];lines=[];probes=[];t=[];outputs=OUTPUTS[model];state=state or {}
    for k,node in enumerate(ns):
        probe=f'Vterminal{index}_{k}';inside=f't{index}_{k}';t.append(inside);probes.append((probe.lower(),node));lines.append(f'{probe} {node} {inside} 0')
    high=p['logicVoltage'];threshold=p.get('threshold',high/2);r=p['outputResistance'];main=(outputs[0],1 if model=='clock' else -1)
    test=lambda k:f'(v({t[k]})>{threshold})'
    for k,n in enumerate(t):
        if k not in outputs:lines.append(f'Rinput{index}_{k} {n} 0 1e9')
    targets={};enabled={}
    a=test(0);b=test(1) if len(t)>2 else '0'
    if model in ('and','or','nand','nor','xor','xnor'):
        expression={'and':f'({a}&&{b})','or':f'({a}||{b})','nand':f'!({a}&&{b})','nor':f'!({a}||{b})','xor':f'({a}!={b})','xnor':f'({a}=={b})'}[model]
        targets[2]=f'({expression}?{high}:0)'
    elif model=='not':targets[1]=f'({a}?0:{high})'
    elif model=='tristate':targets[2]=f'({a}?{high}:0)';enabled[2]=test(1)
    elif model=='mux':targets[3]=f'({test(2)}?({test(1)}?{high}:0):({a}?{high}:0))'
    elif model=='demux':targets={2:f'({a}&&!{b}?{high}:0)',3:f'({a}&&{b}?{high}:0)'}
    elif model=='decoder':
        for value in range(4):targets[value+2]=f'({a}=={value&1}&&{b}=={(value>>1)&1}?{high}:0)'
    elif model=='clock':
        period=1/p['frequency'];edge=period*1e-6
        source='0' if p['dutyCycle']==0 else str(high) if p['dutyCycle']==100 else f'PULSE(0 {high} {p["delay"]} {edge} {edge} {max(period*1e-9,period*p["dutyCycle"]/100-edge)} {period})'
        lines += [f'Vclock{index} clock{index} {t[1]} {source}',f'Rclock{index} clock{index} {t[0]} {r}']
    elif model in STATEFUL:
        initial=int(p['initialState']);q=state.get('q',initial)
        if not transient:
            if model=='counter':targets={k+2:str(high if (q>>k)&1 else 0) for k in range(4)}
            else:targets={outputs[0]:str(high if q else 0)};targets.update({k:str(0 if q else high) for k in outputs[1:]})
        elif model in ('schmitt','srLatch'):
            memory=f'memory{index}';previous=f'(v({memory})>{threshold}?{high}:0)'
            target=f'(v({t[0]})>{p["highThreshold"]}?0:(v({t[0]})<{p["lowThreshold"]}?{high}:{previous}))' if model=='schmitt' else f'({test(1)}?0:({a}?{high}:{previous}))'
            lines += [f'Bmemory{index} target{index} 0 V={target}',f'Rmemory{index} target{index} {memory} 1000',f'Cmemory{index} {memory} 0 1p IC={high if initial else 0}']
            targets[outputs[0]]=f'(v({memory})>{threshold}?{high}:0)'
            for k in outputs[1:]:targets[k]=f'(v({memory})>{threshold}?0:{high})'
        else:
            count=4 if model=='counter' else 1;clock=0 if model=='counter' else 2 if model=='jkff' else 1
            for bit in range(count):
                master=f'master{index}_{bit}';slave=f'slave{index}_{bit}';old=f'(v({slave})>{threshold})'
                if model=='dff':data=a
                elif model=='jkff':data=f'(({a}&&!{old})||(!{test(1)}&&{old}))'
                else:
                    lower='&&'.join(f'(v(slave{index}_{k})>{threshold})' for k in range(bit)) or '1'
                    data=f'({old}!=({lower}))'
                mtarget=f'(!{test(clock)}?({data}?{high}:0):(v({master})>{threshold}?{high}:0))'
                starget=f'({test(clock)}?(v({master})>{threshold}?{high}:0):({old}?{high}:0))'
                if model=='counter':mtarget=f'({test(1)}?0:{mtarget})';starget=f'({test(1)}?0:{starget})'
                initial_value=high if (initial>>bit)&1 else 0
                lines += [f'Bmaster{index}_{bit} mt{index}_{bit} 0 V={mtarget}',f'Rmaster{index}_{bit} mt{index}_{bit} {master} 1000',f'Cmaster{index}_{bit} {master} 0 1p IC={initial_value}',f'Bslave{index}_{bit} st{index}_{bit} 0 V={starget}',f'Rslave{index}_{bit} st{index}_{bit} {slave} 1000',f'Cslave{index}_{bit} {slave} 0 1p IC={initial_value}']
                targets[outputs[bit] if model=='counter' else outputs[0]]=f'({old}?{high}:0)'
                if model!='counter':targets[outputs[1]]=f'({old}?0:{high})'
    for k,target in targets.items():
        lines.append(f'Blogic{index}_{k} drive{index}_{k} 0 V={target}')
        if k in enabled:lines.append(f'Bres{index}_{k} {t[k]} drive{index}_{k} I=v({t[k]},drive{index}_{k})/({enabled[k]}?{r}:1e12)')
        else:lines.append(f'Rlogic{index}_{k} drive{index}_{k} {t[k]} {r}')
    return lines,probes,main


def advance(circuit):
    """Simultaneously latch every sequential device after a settled DC solve."""
    updates={};changed=False
    from engine import number
    for part in circuit.parts:
        model=part['model']
        if model not in STATEFUL:continue
        p=prepare(part,number);state=circuit.logic_state.get(part['id'],{'q':int(p['initialState']),'clock':False});q=state['q'];ns=part['nodes'];high=lambda k:circuit.voltage(ns[k])>p['threshold']
        clock=high(0 if model=='counter' else 2 if model=='jkff' else 1) if model in ('dff','jkff','counter') else False
        if part['id'] not in circuit.logic_state:state={**state,'clock':clock}
        if model=='schmitt':
            v=circuit.voltage(ns[0]);q=0 if v>p['highThreshold'] else 1 if v<p['lowThreshold'] else q
        elif model=='srLatch':q=0 if high(1) else 1 if high(0) else q
        elif model=='counter' and high(1):q=0
        elif clock and not state['clock']:
            if model=='dff':q=int(high(0))
            elif model=='jkff':q=int((high(0) and not q) or (not high(1) and q))
            elif model=='counter':q=(q+1)%16
        changed|=q!=state['q'];updates[part['id']]={'q':q,'clock':clock}
    circuit.logic_state.update(updates)
    return changed
