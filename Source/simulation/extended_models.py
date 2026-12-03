"""Validated generic models beyond the original DC catalog."""
import math

SPECS={
 'capacitor':{'ratedVoltage':(50,.001,1e6),'initialVoltage':(0,-1e6,1e6)},
 'elco':{'ratedVoltage':(16,.001,1e6),'initialVoltage':(0,-1e6,1e6)},
 'variableCapacitor':{'initialVoltage':(0,-1e6,1e6)},
 'inductor':{'seriesResistance':(.1,0,1e6),'initialCurrent':(0,-1e6,1e6)},
 'variableInductor':{'seriesResistance':(.1,0,1e6),'initialCurrent':(0,-1e6,1e6)},
 'transformer':{'ratio':(1,1e-6,1e6),'primaryInductance':(.1,1e-9,1e6),'coupling':(.999,.001,.999999),'windingResistance':(1,.001,1e6)},
 'acSupply':{'frequency':(50,1e-6,1e9),'phase':(0,-360,360)},
 'pulseSource':{'lowVoltage':(0,-1e6,1e6),'frequency':(1000,1e-6,1e9),'dutyCycle':(50,0,100),'delay':(0,0,1000)},
 'vcvs':{},'vccs':{},'ccvs':{},'cccs':{},
 'closedButton':{},'dpst':{},'dpdt':{},
}
TERMINALS={k:4 if k in ('transformer','vcvs','vccs','ccvs','cccs','dpst') else 6 if k=='dpdt' else 2 for k in SPECS}
LABELS={k:['1','2'] for k in SPECS}
LABELS.update(transformer=['P1','P2','S1','S2'],dpst=['1','2','3','4'],dpdt=['COM1','NO1','NC1','COM2','NO2','NC2'])
for k in ('vcvs','vccs','ccvs','cccs'):LABELS[k]=['OUT+','OUT−','CTRL+','CTRL−']
for k in ('acSupply','pulseSource','elco'):LABELS[k]=['+','−']
CONTACTS={'closedButton','dpst','dpdt'}


def prepare(part,number):
    model=part['model'];params=part.get('parameters',{});schema=SPECS[model]
    if set(params)-set(schema):raise ValueError('Unknown model parameter')
    p={k:params.get(k,s[0]) for k,s in schema.items()}
    for k,(_,low,high) in schema.items():
        if type(p[k]) not in (int,float) or not math.isfinite(p[k]) or not low<=p[k]<=high:raise ValueError(f'Parameter {k} must be from {low} to {high}')
    unit={'capacitor':'F','elco':'F','variableCapacitor':'F','inductor':'H','variableInductor':'H','acSupply':'V','pulseSource':'V','vcvs':r'(?:V/V)','vccs':'S','ccvs':r'(?:Ω|ohm|Ohm)','cccs':r'(?:A/A)'}.get(model)
    if unit:
        p['value']=number(part.get('value'),unit)
        if model in ('capacitor','elco','variableCapacitor','inductor','variableInductor') and not 1e-15<=p['value']<=1e6:raise ValueError('Capacitance/inductance must be positive and within range')
    if model=='acSupply' and p['value']<0:raise ValueError('RMS voltage must be nonnegative')
    if model in ('acSupply','pulseSource') and part['nodes'][0]==part['nodes'][1]:raise ValueError('The source terminals are shorted together')
    return p


def netlist(part,index,p,closed=False):
    model=part['model'];ns=part['nodes'];lines=[];probes=[];t=[]
    for k,node in enumerate(ns):
        probe=f'Vterminal{index}_{k}';inside=f't{index}_{k}'
        lines.append(f'{probe} {node} {inside} 0');probes.append((probe.lower(),node));t.append(inside)
    a,b=t[:2];main=(0,1)
    if model in ('capacitor','elco','variableCapacitor'):lines.append(f'Cpart{index} {a} {b} {p["value"]} IC={p["initialVoltage"]}')
    elif model in ('inductor','variableInductor'):
        lines += [f'Lpart{index} {a} winding{index} {p["value"]} IC={p["initialCurrent"]}',f'Rwinding{index} winding{index} {b} {max(1e-6,p["seriesResistance"])}']
    elif model=='transformer':
        c,d=t[2:];l=p['primaryInductance'];ratio=p['ratio'];secondary=l/(ratio*ratio)
        if not 1e-15<=secondary<=1e12:raise ValueError('Secondary inductance is out of range')
        lines += [f'Lprimary{index} {a} windingp{index} {l}',f'Lsecondary{index} {c} windings{index} {secondary}',f'Kpart{index} Lprimary{index} Lsecondary{index} {p["coupling"]}',f'Rwindingp{index} windingp{index} {b} {p["windingResistance"]}',f'Rwindings{index} windings{index} {d} {p["windingResistance"]}']
    elif model in ('acSupply','pulseSource'):
        if model=='acSupply':source=f'SIN(0 {p["value"]*math.sqrt(2)} {p["frequency"]} 0 0 {p["phase"]})'
        elif p['dutyCycle']==0:source=''
        elif p['dutyCycle']==100:source=''
        else:
            period=1/p['frequency'];edge=period*1e-6;width=max(period*1e-9,period*p['dutyCycle']/100-edge)
            source=f'PULSE({p["lowVoltage"]} {p["value"]} {p["delay"]} {edge} {edge} {width} {period})'
        lines += [f'Vpart{index} source{index} {b} DC {p["value"]*math.sqrt(2)*math.sin(math.radians(p["phase"])) if model=="acSupply" else p["lowVoltage"] if p["dutyCycle"]<100 else p["value"]} {source}',f'Rsource{index} {a} source{index} .05']
    elif model in ('vcvs','vccs'):lines.append(f'{"E" if model=="vcvs" else "G"}part{index} {a} {b} {t[2]} {t[3]} {p["value"]}')
    elif model in ('ccvs','cccs'):
        lines += [f'Vcontrol{index} {t[2]} {t[3]} 0',f'{"H" if model=="ccvs" else "F"}part{index} {a} {b} Vcontrol{index} {p["value"]}']
    elif model=='closedButton':lines.append(f'Rcontact{index} {a} {b} {1e12 if closed else .1}')
    elif model=='dpst':
        for pole in range(2):lines.append(f'Rcontact{index}_{pole} {t[2*pole]} {t[2*pole+1]} {.1 if closed else 1e12}')
    elif model=='dpdt':
        for pole in range(2):
            common,no,nc=t[pole*3:pole*3+3]
            lines += [f'Rno{index}_{pole} {common} {no} {.1 if closed else 1e12}',f'Rnc{index}_{pole} {common} {nc} {1e12 if closed else .1}']
    return lines,probes,main
