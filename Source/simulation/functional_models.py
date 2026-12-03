"""Generic analog, optoelectronic and electromechanical model contracts."""
import math

SPECS={
 'varistor':{'exponent':(20,1,50),'referenceCurrent':(.001,1e-9,1),'maximumCurrent':(100,.001,1e6)},
 'photodiode':{'illuminance':(100,0,1e6),'responsivity':(1e-7,1e-12,.01)},
 'phototransistor':{'illuminance':(100,0,1e6),'responsivity':(1e-6,1e-12,.01)},
 'varicap':{'capacitance':(50e-12,1e-15,.001),'junctionPotential':(.7,.01,100),'grading':(.5,0,.99)},
 'thyristor':{'gateThreshold':(.65,.01,100),'holdingCurrent':(.005,1e-6,100),'onResistance':(.1,.001,1e6)},
 'triac':{'gateThreshold':(.65,.01,100),'holdingCurrent':(.005,1e-6,100),'onResistance':(.1,.001,1e6)},
 'opamp':{'gain':(100000,1,1e9),'outputResistance':(50,.001,1e6),'positiveRail':(15,-1e6,1e6),'negativeRail':(-15,-1e6,1e6)},
 'opampPowered':{'gain':(100000,1,1e9),'outputResistance':(50,.001,1e6),'quiescentCurrent':(.001,0,1)},
 'comparator':{'gain':(10000,1,1e9),'outputResistance':(50,.001,1e6),'quiescentCurrent':(.001,0,1)},
 'regulator':{'dropout':(1.2,0,100),'outputResistance':(.1,.001,1e6),'quiescentCurrent':(.001,0,1)},
 'sensor':{'outputVoltage':(1.65,0,100),'outputResistance':(1000,.001,1e6),'quiescentCurrent':(.001,0,1)},
 'relay':{'coilVoltage':(5,.001,1e6),'coilResistance':(125,.001,1e6),'coilInductance':(.1,1e-9,1e6),'pickup':(.8,.01,2),'dropout':(.2,0,1.99)},
 'relayCoil':{'coilResistance':(125,.001,1e6),'coilInductance':(.1,1e-9,1e6)},
 'relayContact':{},'relayNC':{},'relayChangeover':{},
 'fuse':{'resistance':(.05,.001,1e6),'tripTime':(.1,1e-6,1000)},
 'motor':{'ratedVoltage':(6,.001,1e6),'armatureResistance':(10,.001,1e6),'armatureInductance':(.001,1e-9,1e6),'torqueConstant':(.02,1e-6,100),'inertia':(.0001,1e-9,1e6),'friction':(.0001,1e-9,1e6),'loadTorque':(0,-1e6,1e6)},
 'servo':{'angle':(90,0,180),'controlVoltage':(3.3,.1,24),'responseTime':(.1,1e-6,100),'quiescentCurrent':(.01,.000001,10)},
 'speaker':{'inductance':(.0001,1e-9,100)},'buzzer':{'resistance':(100,.001,1e6),'threshold':(1,.01,100)},
 'rgbLed':{},'sevenSegment':{},'connector':{},'hbridge':{},
}
TERMINALS={k:2 for k in SPECS}
TERMINALS.update(thyristor=3,triac=3,opamp=3,opampPowered=5,comparator=5,regulator=3,sensor=3,relay=5,relayChangeover=3,servo=3,rgbLed=4,sevenSegment=9,connector=4,hbridge=14)
LABELS={k:['1','2'] for k in SPECS}
LABELS.update(photodiode=['A','K'],varicap=['A','K'],phototransistor=['C','E'],thyristor=['A','K','G'],triac=['MT1','MT2','G'],opamp=['+','−','OUT'],opampPowered=['IN+','IN−','OUT','V+','V−'],comparator=['IN+','IN−','OUT','V+','V−'],regulator=['IN','GND','OUT'],sensor=['VCC','GND','OUT'],relay=['A1','A2','COM','NO','NC'],relayCoil=['A1','A2'],relayContact=['COM','NO'],relayNC=['COM','NC'],relayChangeover=['COM','NO','NC'],motor=['+','−'],servo=['VCC','GND','PWM'],buzzer=['+','−'],rgbLed=['R','G','B','K'],sevenSegment=['a','b','c','d','e','f','g','dp','K'],connector=['1','2','3','4'],hbridge=['VM','VCC','GND','STBY','AIN1','AIN2','PWMA','AO1','AO2','BIN1','BIN2','PWMB','BO1','BO2'])
CONTACTS={'relayContact','relayNC','relayChangeover'}


def prepare(part,number):
    model=part['model'];schema=SPECS[model];params=part.get('parameters',{})
    if set(params)-set(schema):raise ValueError('Unknown model parameter')
    p={key:params.get(key,spec[0]) for key,spec in schema.items()}
    for key,(_,low,high) in schema.items():
        if type(p[key]) not in (int,float) or not math.isfinite(p[key]) or not low<=p[key]<=high:raise ValueError(f'Parameter {key} must be from {low} to {high}')
    unit={'varistor':'V','regulator':'V','relayCoil':'V','fuse':'A','speaker':r'(?:Ω|ohm|Ohm)'}.get(model)
    if unit:
        p['value']=number(part.get('value'),unit)
        if p['value']<=0:raise ValueError('Rated value must be positive')
    if model=='opamp' and p['negativeRail']>=p['positiveRail']:raise ValueError('Positive rail must exceed negative rail')
    if model=='relay' and p['dropout']>=p['pickup']:raise ValueError('Dropout must be below pickup')
    return p


def netlist(part,index,p,closed=False,transient=False,latched=False):
    model=part['model'];lines=[];probes=[];t=[]
    for k,node in enumerate(part['nodes']):
        probe=f'Vterminal{index}_{k}';inside=f't{index}_{k}'
        lines.append(f'{probe} {node} {inside} 0');probes.append((probe.lower(),node));t.append(inside)
    a,b=t[:2];main=(0,1);v=lambda x,y:f'v({x},{y})'
    if model=='varistor':
        voltage=v(a,b);current=f'{p["referenceCurrent"]}*pow(min(abs({voltage})/{p["value"]},1000),{p["exponent"]})'
        lines.append(f'Bpart{index} {a} {b} I=({voltage}>=0?1:-1)*{p["maximumCurrent"]}*tanh(({current})/{p["maximumCurrent"]})')
    elif model in ('photodiode','varicap'):
        params=f'CJO={p["capacitance"]} VJ={p["junctionPotential"]} M={p["grading"]}' if model=='varicap' else ''
        lines += [f'Dpart{index} {a} {b} model{index}',f'.model model{index} D(Is=2.52e-9 N=1.75 Rs=2 {params})']
        if model=='photodiode':lines.append(f'Iphoto{index} {b} {a} {p["illuminance"]*p["responsivity"]}')
    elif model=='phototransistor':lines.append(f'Bpart{index} {a} {b} I={p["illuminance"]*p["responsivity"]}*tanh(max(0,{v(a,b)})/.1)')
    elif model in ('thyristor','triac'):
        gate=t[2];reference=b if model=='thyristor' else a
        permitted=f'{v(a,b)}>0' if model=='thyristor' else '1'
        trigger=f'({v(gate,reference)}>{p["gateThreshold"]})' if model=='thyristor' else f'(abs({v(gate,reference)})>{p["gateThreshold"]})'
        holding=f'i(Vterminal{index}_0)' if model=='thyristor' else f'abs(i(Vterminal{index}_1))'
        control=f'((({permitted})&&{trigger})||{holding}>{p["holdingCurrent"]})?1:0'
        lines += [f'Rgate{index} {gate} {reference} 1000',f'Btrigger{index} trigger{index} 0 V={control}',f'Spart{index} {a} {b} trigger{index} 0 switch{index} '+('ON' if latched else 'OFF'),f'.model switch{index} SW(Ron={p["onResistance"]} Roff=1e12 Vt=.5 Vh=.1)']
    elif model in ('opamp','opampPowered','comparator'):
        output=t[2];main=(2,-1) if model=='opamp' else (2,4);gain=p['gain'];r=p['outputResistance'];diff=v(a,b)
        if model=='opamp':lo=str(p['negativeRail']);hi=str(p['positiveRail']);ref='0'
        else:lo=f'v({t[4]})';hi=f'v({t[3]})';ref=t[4]
        target=f'({lo}+({hi}-{lo})*(.5+.5*tanh({gain}*{diff})))' if model=='comparator' else f'min(max({gain}*{diff},{lo}),max({lo},{hi}))'
        if model!='opamp':target=f'({hi}>{lo}+0.1?{target}:{lo})'
        lines += [f'Rin{index}a {a} {ref} 1e9',f'Rin{index}b {b} {ref} 1e9',f'Boutput{index} amp{index} 0 V={target}',f'Routput{index} amp{index} {output} {r}']
        if model!='opamp':
            out_current=f'i(Vterminal{index}_2)';voltage=v(output,t[4]);supply=v(t[3],t[4])
            lines.append(f'Bpower{index} {t[3]} {t[4]} I=({supply}>.1?{p["quiescentCurrent"]}+max(0,-{voltage}*{out_current}+({out_current})^2*{r})/max(.1,{supply}):0)')
    elif model in ('regulator','sensor'):
        output=t[2];main=(2,1);supply=v(a,b);r=p['outputResistance']
        target=f'min({p["value"]},max(0,{supply}-{p["dropout"]}))' if model=='regulator' else f'min({p["outputVoltage"]},max(0,{supply}))'
        lines += [f'Boutput{index} output{index} {b} V={target}',f'Routput{index} output{index} {output} {r}',f'Bpower{index} {a} {b} I=({supply}>.1?{p["quiescentCurrent"]}+max(0,-i(Vterminal{index}_2)):0)']
    elif model in ('relay','relayCoil'):
        lines += [f'Lcoil{index} {a} coil{index} {p["coilInductance"]}',f'Rcoil{index} coil{index} {b} {p["coilResistance"]}']
        if model=='relay':
            com,no,nc=t[2:];average=(p['pickup']+p['dropout'])*p['coilVoltage']/2;delta=(p['pickup']-p['dropout'])*p['coilVoltage']/2
            lines += [f'Bcoil{index} magnetic{index} 0 V=abs(i(Vterminal{index}_0))*{p["coilResistance"]}',f'Bcoilnc{index} magneticnc{index} 0 V=-v(magnetic{index})',f'Sno{index} {com} {no} magnetic{index} 0 no{index} '+('ON' if latched else 'OFF'),f'Snc{index} {com} {nc} magneticnc{index} 0 nc{index} '+('OFF' if latched else 'ON'),f'.model no{index} SW(Ron=.1 Roff=1e12 Vt={average} Vh={delta})',f'.model nc{index} SW(Ron=.1 Roff=1e12 Vt={-average} Vh={delta})']
    elif model in CONTACTS:
        actuated=not closed if model=='relayNC' else closed
        if model=='relayChangeover':lines += [f'Rno{index} {a} {b} {.1 if closed else 1e12}',f'Rnc{index} {a} {t[2]} {1e12 if closed else .1}']
        else:lines.append(f'Rpart{index} {a} {b} {.1 if actuated else 1e12}')
    elif model=='fuse':
        if transient:
            heat=f'max(0,(i(Vterminal{index}_0)/{p["value"]})^2-1)/{p["tripTime"]}'
            lines += [f'Bheat{index} 0 heat{index} I=({heat})',f'Cheat{index} heat{index} 0 1 IC=0',f'Rheat{index} heat{index} 0 1e12',f'Btrip{index} trip{index} 0 V=-v(heat{index})',f'Sfuse{index} {a} {b} trip{index} 0 fuse{index} ON',f'.model fuse{index} SW(Ron={p["resistance"]} Roff=1e12 Vt=-1 Vh=.01)']
        else:lines.append(f'Rpart{index} {a} {b} {p["resistance"]}')
    elif model=='motor':
        lines += [f'Rarmature{index} {a} armature{index} {p["armatureResistance"]}',f'Larmature{index} armature{index} emf{index} {p["armatureInductance"]} IC=0',f'Bemf{index} emf{index} {b} V={p["torqueConstant"]}*v(speed{index})',f'Btorque{index} 0 speed{index} I={p["torqueConstant"]}*i(Vterminal{index}_0)-{p["loadTorque"]}',f'Crotor{index} speed{index} 0 {p["inertia"]} IC=0',f'Rfriction{index} speed{index} 0 {1/p["friction"]}']
    elif model=='speaker':lines += [f'Rpart{index} {a} voice{index} {p["value"]}',f'Lvoice{index} voice{index} {b} {p["inductance"]} IC=0']
    elif model=='buzzer':lines.append(f'Rpart{index} {a} {b} {p["resistance"]}')
    elif model=='servo':
        lines += [f'Rsupply{index} {a} {b} 1e6',f'Rcontrol{index} {t[2]} {b} 1e6',f'Bpower{index} {a} {b} I=({v(a,b)}>0.1?{p["quiescentCurrent"]}:0)',f'Rinput{index} {t[2]} filter{index} {p["responseTime"]/1e-9}',f'Cfilter{index} filter{index} {b} 1e-9 IC={p["controlVoltage"]*(.05+.05*p["angle"]/180)}']
    elif model in ('rgbLed','sevenSegment'):
        cathode=t[-1];main=(0,len(t)-1)
        for k,anode in enumerate(t[:-1]):lines.append(f'Dlight{index}_{k} {anode} {cathode} model{index}')
        lines.append(f'.model model{index} D(Is=1e-20 N=2 Rs=2)')
    elif model=='connector':
        for k,n in enumerate(t):lines.append(f'Rpin{index}_{k} {n} 0 1e12')
    elif model=='hbridge':
        vm,vcc,gnd,stby=t[:4];main=(0,2);enabled=f'({v(vm,gnd)}>2.5&&{v(vcc,gnd)}>2.7&&{v(stby,gnd)}>.7*{v(vcc,gnd)})'
        for control in t[3:7]+t[9:12]:lines.append(f'Rinput{index}_{t.index(control)} {control} {gnd} 1e9')
        for first,second,pwm,out1,out2 in [(4,5,6,7,8),(9,10,11,12,13)]:
            forward=f'({v(t[first],gnd)}>.7*{v(vcc,gnd)})';reverse=f'({v(t[second],gnd)}>.7*{v(vcc,gnd)})';pulse=f'({v(t[pwm],gnd)}>.001)'
            drive=f'({enabled}&&(!{pulse}||{forward}||{reverse}))'
            for output,high in [(out1,f'({forward}&&!{reverse})'),(out2,f'({reverse}&&!{forward})')]:
                lines += [f'Bbridge{index}_{output} drive{index}_{output} {gnd} V=({enabled}&&{pulse}&&{high}?{v(vm,gnd)}*min(1,max(0,{v(t[pwm],gnd)}/max(.1,{v(vcc,gnd)}))):0)',f'Bload{index}_{output} {t[output]} drive{index}_{output} I={v(t[output],f"drive{index}_{output}")}/({drive}?.25:1e12)']
                lines += [f'Dhigh{index}_{output} {t[output]} {vm} body{index}',f'Dlow{index}_{output} {gnd} {t[output]} body{index}']
        lines.append(f'.model body{index} D(Is=2.52e-9 N=1.75 Rs=.1)')
        power='+'.join(f'{v(t[k],gnd)}*i(Vterminal{index}_{k})' for k in (7,8,12,13))
        lines += [f'Bpower{index} {vm} {gnd} I=({v(vm,gnd)}>2.5?({enabled}?.001:.000001)+max(0,-({power}))/max(.1,{v(vm,gnd)}):0)',f'Rlogic{index} {vcc} {gnd} 10000']
    return lines,probes,main
