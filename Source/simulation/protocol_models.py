"""Powered/wired functional bus peripherals; not bit-level or OS emulation."""
import copy
import math
import time

SPECS={
 'i2c':{'address':(32,8,119)},'spi':{},'adc':{},
 'dac':{'address':(96,96,102),'initialCode':(0,0,4095)},
 'tempSensor':{'temperature':(25,-40,125)},'lightSensor':{'illuminance':(100,0,65535)},
 'oled':{'address':(60,60,61)},'uart':{},
}
LABELS={'i2c':['VCC','GND','SDA','SCL'],'spi':['VCC','GND','MOSI','MISO','SCLK','CS'],'adc':['VDD','VREF','AGND','CLK','DOUT','DIN','/CS','DGND','CH0','CH1','CH2','CH3','CH4','CH5','CH6','CH7'],'dac':['VCC','GND','SDA','SCL','OUT','A0'],'tempSensor':['VCC','GND','SDA','SCL','ALERT','ADD0'],'lightSensor':['VCC','GND','SDA','SCL','ADDR'],'oled':['VCC','GND','SDA','SCL'],'uart':['VCC','GND','TX','RX']}
TERMINALS={k:len(v) for k,v in LABELS.items()}
I2C={'i2c','dac','tempSensor','lightSensor','oled'}


def prepare(part,number):
    schema=SPECS[part['model']];params=part.get('parameters',{})
    if set(params)-set(schema):raise ValueError('Unknown peripheral parameter')
    p={k:params.get(k,s[0]) for k,s in schema.items()}
    for k,(_,low,high) in schema.items():
        if type(p[k]) not in (int,float) or not math.isfinite(p[k]) or not low<=p[k]<=high or k in ('address','initialCode') and p[k]!=int(p[k]):raise ValueError(f'Invalid peripheral parameter {k}')
    if part['model']=='dac' and int(p['address'])&1:raise ValueError('MCP4725 base address must be even; A0 selects the low address bit')
    return p


def powered(circuit,part):
    model=part['model'];ns=part['nodes'];ground=7 if model=='adc' else 1
    voltage=circuit.voltage(ns[0])-circuit.voltage(ns[ground])
    low,high=(1.4,3.6) if model=='tempSensor' else (2.4,3.6) if model=='lightSensor' else (2.7,5.5)
    return low<=voltage<=high


def netlist(part,index,p,state):
    model=part['model'];lines=[];probes=[];t=[]
    for k,node in enumerate(part['nodes']):
        probe=f'Vterminal{index}_{k}';inside=f't{index}_{k}';t.append(inside);probes.append((probe.lower(),node));lines.append(f'{probe} {node} {inside} 0')
    g=t[7] if model=='adc' else t[1];supply=f'v({t[0]},{g})';low=1.4 if model=='tempSensor' else 2.4 if model=='lightSensor' else 2.7
    high=3.6 if model in ('tempSensor','lightSensor') else 5.5;active=f'({supply}>={low}&&{supply}<={high})'
    lines.append(f'Bpower{index} {t[0]} {g} I=({active}?.0005:0)')
    for k,n in enumerate(t):
        if k not in (0,7 if model=='adc' else 1):lines.append(f'Rinput{index}_{k} {n} {g} 1e12')
    if model in I2C:
        for k in (2,3):lines.append(f'Rpull{index}_{k} {t[0]} {t[k]} 10000')
    if model=='dac':
        pd=state.get('pd',0);code=state.get('code',int(p['initialCode']))
        target=f'({active}?{supply}*{code}/4096:0)'
        lines += [f'Bdac{index} output{index} {g} V={target}',f'Routput{index} output{index} {t[4]} {100 if not pd else 1e12}']
        if pd:lines.append(f'Rpowerdown{index} {t[4]} {g} { {1:1000,2:100000,3:500000}[pd]}')
    if model=='tempSensor':
        pull_low=state.get('alert',False)!=bool(state.get('config',0x60A0)&0x400)
        lines.append(f'Ralert{index} {t[4]} {g} {100 if pull_low else 1e12}')
    return lines,probes,(0,7 if model=='adc' else 1)


class Bus:
    def __init__(self,circuit):
        self.circuit=circuit;self.state={};self.now=time.monotonic

    def initial(self,part):
        from engine import number
        p=prepare(part,number);kind=part['model'];s={'powered':False,'transactions':0}
        if kind=='i2c':s.update(memory=[0]*256,pointer=0)
        if kind=='dac':s.update(code=int(p['initialCode']),eeprom=int(p['initialCode']),pd=0,eepromPd=0,busy=0)
        if kind=='tempSensor':s.update(config=0x60A0,pointer=0,low=0x4B00,high=0x5000,temperature=0,sampled=False,alert=False,faults=0,phase='high',ready=self.now()+.026)
        if kind=='lightSensor':s.update(on=False,mode=0,sampled=False,mt=69,ready=float('inf'),sample=0)
        if kind=='oled':s.update(memory=[0]*1024,page=0,column=0,pageStart=0,pageEnd=7,colStart=0,colEnd=127,mode=2,on=False,inverse=False,entire=False,contrast=127,remap=False,reverse=False,start=0,offset=0,multiplex=63,pending=None)
        if kind=='uart':s.update(rx=[],tx=0)
        return s

    def get(self,part):
        if part['id'] not in self.state:self.state[part['id']]=self.initial(part)
        return self.state[part['id']]

    def refresh(self,part):
        s=self.get(part);on=powered(self.circuit,part)
        if s['powered'] and not on:
            old=s;s=self.initial(part)
            if part['model']=='dac':s.update(eeprom=old['eeprom'],code=old['eeprom'],pd=old['eepromPd'],eepromPd=old['eepromPd'])
            self.state[part['id']]=s
        s['powered']=on
        if not on:return s
        now=self.now();kind=part['model']
        if kind=='dac' and s.get('pending') and now>=s['busy']:
            s['eeprom'],s['eepromPd']=s.pop('pending')
        if kind=='tempSensor' and now>=s['ready']:
            temperature=part.get('parameters',{}).get('temperature',25);s['temperature']=temperature;s['sampled']=True
            em=bool(s['config']&16);shift=3 if em else 4
            def threshold(key):
                raw=s[key];raw=raw-65536 if raw&0x8000 else raw
                return (raw>>shift)/16
            wanted=temperature>=threshold('high') if not s['alert'] else temperature<=threshold('low')
            if s['config']&0x200:wanted=temperature>=threshold('high') if s['phase']=='high' else temperature<=threshold('low')
            s['faults']=s['faults']+1 if wanted else 0
            if s['faults']>=[1,2,4,6][(s['config']>>11)&3]:s['alert']=True if s['config']&0x200 else not s['alert'];s['faults']=0
            s['ready']=float('inf') if s['config']&0x100 else now+1/[.25,1,4,8][(s['config']>>6)&3]
        if kind=='lightSensor' and s['on'] and s['mode'] and now>=s['ready']:
            lux=part.get('parameters',{}).get('illuminance',100);mode=s['mode']
            raw=round(lux*1.2*s['mt']/69*(2 if mode in (0x11,0x21) else 1))
            if mode in (0x13,0x23):raw=(raw//4)*4
            s['sample']=max(0,min(65535,raw));s['sampled']=True
            s['ready']=now+(.016 if mode in (0x13,0x23) else .12)*s['mt']/69
            if mode>=0x20:s['on']=False
        return s

    def address(self,part):
        from engine import number
        p=prepare(part,number);ns=part['nodes'];supply=self.circuit.voltage(ns[0])-self.circuit.voltage(ns[1]);high=lambda k:self.circuit.voltage(ns[k])-self.circuit.voltage(ns[1])>.7*supply
        if part['model']=='tempSensor':return 0x48+(2 if ns[5]==ns[2] else 3 if ns[5]==ns[3] else 1 if high(5) else 0)
        if part['model']=='lightSensor':return 0x5C if high(4) else 0x23
        return int(p['address'])+(int(high(5)) if part['model']=='dac' else 0)

    def pi_nodes(self):
        pi=next((p for p in self.circuit.parts if p['model']=='pi'),None)
        if not pi:raise ValueError('Bus simulation requires a Raspberry Pi with the corresponding header pins')
        return dict(zip(pi['pins'],pi['nodes']))

    @staticmethod
    def bytes(data):
        if not isinstance(data,list) or len(data)>2048 or any(type(v)!=int or not 0<=v<=255 for v in data):raise ValueError('Bus data must contain at most 2048 bytes')
        return data

    def transfer(self,request):
        c=self.circuit
        if c.analysis=='transient':raise ValueError('Functional bus transfers require a live DC/Python session')
        protocol=request.get('protocol');operation=request.get('operation','transfer');pi=self.pi_nodes()
        bus=request.get('bus',1 if protocol=='i2c' else 0)
        if type(bus)!=int or bus!=(1 if protocol=='i2c' else 0):raise ValueError('Unavailable simulated bus number')
        if protocol=='spi' and (type(request.get('device',0))!=int or request.get('device',0) not in (0,1)):raise ValueError('Invalid SPI chip select')
        if protocol not in ('i2c','spi','uart'):raise ValueError('Unknown simulated bus')
        if operation=='init':
            required=(3,5) if protocol=='i2c' else (19,21,23,24 if request.get('device',0)==0 else 26) if protocol=='spi' else (8,10)
            if any(pin not in pi for pin in required):raise ValueError('Add the required Raspberry Pi bus/header pins to the circuit')
            if protocol=='spi':
                from engine import PHYSICAL
                for pin,value in [(19,0),(23,1 if request.get('mode',0)&2 else 0),(24 if request.get('device',0)==0 else 26,1)]:c.gpio[PHYSICAL[pin]]={'mode':'out','pull':'off','value':value}
            c.solve();return []
        data=self.bytes(request.get('write',[]));length=request.get('read',0)
        if type(length)!=int or not 0<=length<=2048:raise ValueError('Bus read length must be from 0 to 2048')
        c.solve();matches=[]
        if protocol=='i2c':
            if request.get('bus',1)!=1:raise ValueError('Only simulated I2C bus 1 is available')
            address=request.get('address')
            if type(address)!=int or not 8<=address<=119:raise ValueError('Invalid I2C address')
            for p in c.parts:
                if p['model'] in I2C and p['nodes'][1]==0 and pi.get(3)==p['nodes'][2] and pi.get(5)==p['nodes'][3] and self.refresh(p)['powered'] and self.address(p)==address:matches.append(p)
        elif protocol=='spi':
            if request.get('bus',0)!=0 or request.get('device',0) not in (0,1):raise ValueError('Only simulated SPI0 CE0/CE1 are available')
            for p in c.parts:
                if p['model'] not in ('spi','adc'):continue
                mapping={19:5,21:4,23:3,24 if request.get('device',0)==0 else 26:6} if p['model']=='adc' else {19:2,21:3,23:4,24 if request.get('device',0)==0 else 26:5}
                if p['nodes'][7 if p['model']=='adc' else 1]==0 and all(pin in pi and pi[pin]==p['nodes'][slot] for pin,slot in mapping.items()) and self.refresh(p)['powered']:matches.append(p)
        else:
            for p in c.parts:
                if p['model']=='uart' and p['nodes'][1]==0 and pi.get(8)==p['nodes'][3] and pi.get(10)==p['nodes'][2] and self.refresh(p)['powered']:matches.append(p)
        if not matches:raise OSError('No powered, correctly wired peripheral acknowledges this bus/address')
        if len(matches)!=1:raise OSError('Multiple peripherals collide on this bus/address/chip select')
        p=matches[0];s=self.get(p);before=copy.deepcopy(s)
        try:
            if protocol=='i2c':
                vcc=c.voltage(p['nodes'][0])-c.voltage(p['nodes'][1])
                if len(set(p['nodes'][:4]))!=4:raise OSError('I2C data/clock lines are shorted to supply or one another')
                if any(c.voltage(p['nodes'][k])-c.voltage(p['nodes'][1])<.7*vcc for k in (2,3)):raise OSError('I2C SDA/SCL is held low')
                result=self.i2c(p,s,data,length)
            elif protocol=='spi':
                mode=request.get('mode',0)
                if type(mode)!=int or not 0<=mode<=3:raise ValueError('Invalid SPI mode')
                if p['model']=='spi':result=list(data)
                else:
                    speed=request.get('speed',500000)
                    supply=c.voltage(p['nodes'][0])-c.voltage(p['nodes'][7])
                    if type(speed) not in (int,float) or not math.isfinite(speed) or not 1<=speed<=(1350000 if supply<4.5 else 3600000):raise ValueError('SPI clock exceeds the MCP3008 supported supply-dependent rate')
                    if mode not in (0,3) or len(data)!=3 or data[0]!=1:raise ValueError('MCP3008 model supports 24-bit start/single-differential command frames in SPI modes 0 and 3')
                    if abs(c.voltage(p['nodes'][2])-c.voltage(p['nodes'][7]))>.05:raise OSError('MCP3008 analog and digital grounds must be connected')
                    reference=c.voltage(p['nodes'][1])-c.voltage(p['nodes'][2])
                    if not .1<=reference<=c.voltage(p['nodes'][0])-c.voltage(p['nodes'][2])+.01:raise OSError('MCP3008 reference voltage is outside the powered range')
                    channel=(data[1]>>4)&7;single=bool(data[1]&128)
                    positive=c.voltage(p['nodes'][8+channel]);negative=c.voltage(p['nodes'][2] if single else p['nodes'][8+(channel^1)])
                    code=max(0,min(1023,int((positive-negative)/reference*1024+1e-9)))
                    s['lastCode']=code;s['channel']=channel;result=[0,(code>>8)&3,code&255]
            else:
                if operation=='available':return {'available':len(s['rx']),'data':[],'written':0}
                if operation=='purge':s['rx']=[];return {'available':0,'data':[],'written':0}
                if len(s['rx'])+len(data)>8192:raise OSError('Simulated UART receive buffer overflow')
                s['rx'].extend(data);s['tx']+=len(data);read=s['rx'][:length];del s['rx'][:len(read)]
                result={'data':read,'written':len(data),'available':len(s['rx'])}
            s['transactions']+=1;c.cache=None;c.solve();return result
        except Exception:
            self.state[p['id']]=before;c.cache=None;raise

    def i2c(self,p,s,data,length):
        kind=p['model'];now=self.now()
        if kind=='i2c':
            if data:
                s['pointer']=data[0]
                for value in data[1:]:s['memory'][s['pointer']]=value;s['pointer']=(s['pointer']+1)%256
            result=[s['memory'][(s['pointer']+k)%256] for k in range(length)];s['pointer']=(s['pointer']+length)%256;return result
        if kind=='dac':
            if data:
                if now<s['busy']:raise OSError('MCP4725 EEPROM write is busy')
                command=data[0]>>5
                if command in (0,1) and len(data)==2:code=((data[0]&15)<<8)|data[1];pd=(data[0]>>4)&3
                elif command in (2,3) and len(data)==3:code=(data[1]<<4)|(data[2]>>4);pd=(data[0]>>1)&3
                else:raise ValueError('Unsupported MCP4725 command frame')
                s.update(code=code,pd=pd)
                if command==3:s.update(busy=now+.025,pending=(code,pd))
            raw=[(128 if now>=s['busy'] else 0)|(s['pd']<<1),s['code']>>4,(s['code']&15)<<4,(s['eepromPd']<<5)|((s['eeprom']>>8)&15),s['eeprom']&255]
            if length>5:raise ValueError('MCP4725 read supports at most five status/data bytes')
            return raw[:length]
        if kind=='tempSensor':
            if data:
                if data[0]>3:raise ValueError('Invalid TMP102 register pointer')
                s['pointer']=data[0]
                if len(data)>1:
                    if len(data)>3 or s['pointer']==0:raise ValueError('TMP102 temperature register is read-only')
                    key={1:'config',2:'low',3:'high'}[s['pointer']];old=s[key];word=(data[1]<<8)|(data[2] if len(data)>2 else old&255)
                    if key=='config':
                        s[key]=(word&0x9FD0)|0x6000
                        if word&0x8000 and word&0x100:s['ready']=now+.026
                        elif not word&0x100:s['ready']=now+.026
                        else:s['ready']=float('inf')
                    else:s[key]=word
            em=bool(s['config']&16);temperature=(round(s['temperature']*16)<<(3 if em else 4))&65535
            if em:temperature|=1
            cfg=(s['config']&~0x8020)|(0x8000 if now>=s['ready'] or s['ready']==float('inf') else 0)|(0x20 if (s['alert'] if s['config']&0x400 else not s['alert']) else 0)
            word={0:temperature,1:cfg,2:s['low'],3:s['high']}[s['pointer']]
            if length>2:raise ValueError('TMP102 register reads support one or two bytes')
            result=[word>>8,word&255][:length]
            if length and s['config']&0x200 and s['alert']:s['alert']=False;s['faults']=0;s['phase']='low' if s['phase']=='high' else 'high'
            return result
        if kind=='lightSensor':
            for command in data:
                if command==0:s['on']=False
                elif command==1:s['on']=True
                elif command==7:
                    if not s['on']:raise ValueError('BH1750 reset requires power-on command')
                    s['sample']=0
                elif command in (0x10,0x11,0x13,0x20,0x21,0x23):
                    if not 31<=s['mt']<=254:raise ValueError('BH1750 measurement-time register must be from 31 to 254')
                    s.update(on=True,mode=command,ready=now+(.016 if command in (0x13,0x23) else .12)*s['mt']/69)
                elif 0x40<=command<=0x47:s['mt']=(s['mt']&31)|((command&7)<<5)
                elif 0x60<=command<=0x7f:s['mt']=(s['mt']&224)|(command&31)
                else:raise ValueError('Unsupported BH1750 command')
            if length>2:raise ValueError('BH1750 reads support at most two bytes')
            return [s['sample']>>8,s['sample']&255][:length]
        if kind=='oled':
            if length:raise ValueError('SSD1306 functional I2C interface is write-only')
            i=0
            while i<len(data):
                control=data[i];i+=1
                if control&63 or control&128 and i>=len(data):raise ValueError('Invalid SSD1306 control byte')
                end=min(len(data),i+1) if control&128 else len(data);block=data[i:end];i=end
                if control&64:
                    for value in block:
                        s['memory'][s['page']*128+s['column']]=value
                        if s['mode']==1:
                            s['page']+=1
                            if s['page']>s['pageEnd']:s['page']=s['pageStart'];s['column']=s['colStart'] if s['column']>=s['colEnd'] else s['column']+1
                        else:
                            s['column']+=1
                            if s['column']>s['colEnd']:
                                s['column']=s['colStart']
                                if s['mode']==0:s['page']=s['pageStart'] if s['page']>=s['pageEnd'] else s['page']+1
                else:
                    for command in block:self.oled_command(s,command)
            return []
        raise ValueError('Unsupported peripheral')

    @staticmethod
    def oled_command(s,command):
        if s['pending']:
            opcode,needed,args=s['pending'];args.append(command)
            if len(args)<needed:return
            s['pending']=None
            if opcode==0x20:
                if args[0]>2:raise ValueError('Invalid SSD1306 addressing mode')
                s['mode']=args[0]
            elif opcode in (0x21,0x22):
                if not 0<=args[0]<=args[1]<=(127 if opcode==0x21 else 7):raise ValueError('Invalid SSD1306 address window')
                if opcode==0x21:s.update(colStart=args[0],colEnd=args[1],column=args[0])
                else:s.update(pageStart=args[0],pageEnd=args[1],page=args[0])
            elif opcode==0x81:s['contrast']=args[0]
            elif opcode==0xA8:
                if not 15<=args[0]<=63:raise ValueError('Invalid SSD1306 multiplex ratio')
                s['multiplex']=args[0]
            elif opcode==0xD3:s['offset']=args[0]&63
            # Clock/charge-pump/panel electrical setup is accepted but not analog-modeled.
            return
        arguments={0x20:1,0x21:2,0x22:2,0x81:1,0x8D:1,0xA8:1,0xD3:1,0xD5:1,0xD9:1,0xDA:1,0xDB:1}
        if command in arguments:s['pending']=[command,arguments[command],[]]
        elif command in (0xAE,0xAF):s['on']=command==0xAF
        elif command in (0xA6,0xA7):s['inverse']=command==0xA7
        elif command in (0xA4,0xA5):s['entire']=command==0xA5
        elif command in (0xA0,0xA1):s['remap']=command==0xA1
        elif command in (0xC0,0xC8):s['reverse']=command==0xC8
        elif 0xB0<=command<=0xB7:s['page']=command&7
        elif command<=0x0f:s['column']=(s['column']&0x70)|command
        elif command<=0x1f:s['column']=((command&7)<<4)|(s['column']&15)
        elif 0x40<=command<=0x7f:s['start']=command&63
        elif command not in (0x2E,0xE3):raise ValueError('Unsupported SSD1306 command (scroll/animation is not modeled)')

    def device(self,part):
        s=self.get(part) if self.circuit.analysis=='transient' else self.refresh(part);kind=part['model'];on=powered(self.circuit,part);result={'powered':on,'transactions':s['transactions']}
        if kind=='dac':result.update(code=s['code'])
        if kind=='adc':result.update(code=s.get('lastCode',0),channel=s.get('channel',0),sampleValid='lastCode' in s)
        if kind=='tempSensor':result.update(temperature=s['temperature'],alert=s['alert'],sampleValid=s['sampled'])
        if kind=='lightSensor':result.update(raw=s['sample'],lux=s['sample']/1.2*69/max(1,s['mt'])/(2 if s['mode'] in (0x11,0x21) else 1),sampleValid=s['sampled'])
        if kind=='uart':result.update(available=len(s['rx']),transmitted=s['tx'])
        if kind=='oled':
            display=[0]*1024
            if s['on'] and on:
                for y in range(s['multiplex']+1):
                    row=(y+s['start']+s['offset'])%64
                    for x in range(128):
                        source_x=127-x if s['remap'] else x;source_y=63-row if s['reverse'] else row
                        bit=bool(s['memory'][(source_y//8)*128+source_x]&(1<<(source_y%8)))
                        if s['entire'] or bit!=s['inverse']:display[(y//8)*128+x]|=1<<(y%8)
            result.update(display=display,contrast=s['contrast'])
        return result
