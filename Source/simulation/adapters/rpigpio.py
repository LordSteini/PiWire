"""RPi.GPIO digital I/O compatibility adapter, with explicit unsupported errors."""
import sys
import threading
import time
import types
from engine import PHYSICAL


def install(request):
    gpio=types.ModuleType('RPi.GPIO')
    constants={'BCM':11,'BOARD':10,'OUT':0,'IN':1,'LOW':0,'HIGH':1,'PUD_OFF':20,'PUD_DOWN':21,'PUD_UP':22,'RISING':31,'FALLING':32,'BOTH':33}
    gpio.__dict__.update(constants)
    gpio.VERSION='PiWire digital adapter 1'
    mode=None;configured={};events={};event_lock=threading.RLock()
    def pin(channel):
        if mode is None:raise RuntimeError('Call GPIO.setmode(GPIO.BCM or GPIO.BOARD) first')
        value=PHYSICAL.get(channel) if mode==gpio.BOARD else channel
        if type(value)!=int or value not in PHYSICAL.values():raise ValueError(f'Invalid GPIO channel: {channel}')
        return value
    def setmode(value):
        nonlocal mode
        if value not in (gpio.BCM,gpio.BOARD):raise ValueError('Unsupported numbering mode')
        if mode is not None and mode!=value:raise ValueError('Call cleanup before changing numbering mode')
        mode=value
    def setup(channel,direction,pull_up_down=20,initial=None):
        if isinstance(channel,(tuple,list)):
            for item in channel:setup(item,direction,pull_up_down,initial)
            return
        if direction not in (gpio.OUT,gpio.IN) or pull_up_down not in (20,21,22):raise ValueError('Invalid GPIO setup')
        n=pin(channel);request('configure',pin=n,mode='out' if direction==gpio.OUT else 'in',pull={20:'off',21:'down',22:'up'}[pull_up_down]);configured[n]=direction
        if direction==gpio.OUT:request('write',pin=n,value=float(bool(initial)))
    def output(channel,value):
        if isinstance(channel,(tuple,list)):
            values=value if isinstance(value,(tuple,list)) else [value]*len(channel)
            if len(values)!=len(channel):raise ValueError('Channel/value lengths differ')
            for c,v in zip(channel,values):output(c,v)
            return
        n=pin(channel)
        if configured.get(n)!=gpio.OUT:raise RuntimeError('Channel is not configured as an output')
        request('write',pin=n,value=float(bool(value)))
    def input_(channel):
        n=pin(channel)
        if n not in configured:raise RuntimeError('Channel has not been configured')
        return int(request('read',pin=n).get(str(n),False))
    def cleanup(channel=None):
        nonlocal mode
        selected=list(configured) if channel is None else [pin(c) for c in (channel if isinstance(channel,(list,tuple)) else [channel])]
        for n in selected:
            request('configure',pin=n,mode='in',pull='off');configured.pop(n,None)
            with event_lock:events.pop(n,None)
        if channel is None:mode=None
    def add_event_detect(channel,edge,callback=None,bouncetime=None):
        n=pin(channel)
        if configured.get(n)!=gpio.IN:raise RuntimeError('Events require an input')
        if edge not in (31,32,33):raise ValueError('Invalid edge')
        with event_lock:
            if n in events:raise RuntimeError('Edge detection is already enabled')
            events[n]={'channel':channel,'edge':edge,'callbacks':[] if callback is None else [callback],
                       'last':input_(channel),'time':0,'bounce':(bouncetime or 0)/1000,'detected':False}
    def add_event_callback(channel,callback):
        with event_lock:events[pin(channel)]['callbacks'].append(callback)
    def remove_event_detect(channel):
        with event_lock:events.pop(pin(channel),None)
    def event_detected(channel):
        with event_lock:
            item=events.get(pin(channel))
            detected=bool(item and item['detected'])
            if item:item['detected']=False
            return detected
    def poll():
        while True:
            time.sleep(.02)
            with event_lock:items=list(events.items())
            for n,item in items:
                try:level=int(request('read',pin=n).get(str(n),False))
                except Exception:return
                previous=item['last'];item['last']=level
                if level==previous or (item['edge']==31 and not level) or (item['edge']==32 and level):continue
                now=time.monotonic()
                if now-item['time']<item['bounce']:continue
                item['time']=now;item['detected']=True
                for callback in tuple(item['callbacks']):threading.Thread(target=callback,args=(item['channel'],),daemon=True).start()
    def wait_for_edge(channel,edge,bouncetime=None,timeout=None):
        add_event_detect(channel,edge,bouncetime=bouncetime)
        start=time.monotonic()
        try:
            while timeout is None or (time.monotonic()-start)*1000<timeout:
                if event_detected(channel):return channel
                time.sleep(.01)
        finally:remove_event_detect(channel)
        return None
    class PWM:
        def __init__(self,channel,frequency):
            self.pin=pin(channel)
            if configured.get(self.pin)!=gpio.OUT:raise RuntimeError('PWM requires an output')
            self.ChangeFrequency(frequency)
        def start(self,dutycycle):self.ChangeDutyCycle(dutycycle)
        def ChangeDutyCycle(self,value):
            if not 0<=value<=100:raise ValueError('Duty cycle must be 0–100')
            request('write',pin=self.pin,value=value/100)
        def ChangeFrequency(self,value):
            if value<=0:raise ValueError('Frequency must be positive')
            self.frequency=value
        def stop(self):request('write',pin=self.pin,value=0)
    gpio.setmode=setmode;gpio.getmode=lambda:mode;gpio.setwarnings=lambda enabled:None
    gpio.setup=setup;gpio.output=output;gpio.input=input_;gpio.cleanup=cleanup;gpio.PWM=PWM
    gpio.add_event_detect=add_event_detect;gpio.add_event_callback=add_event_callback
    gpio.remove_event_detect=remove_event_detect;gpio.event_detected=event_detected;gpio.wait_for_edge=wait_for_edge
    gpio.gpio_function=lambda channel:configured.get(pin(channel),gpio.IN)
    rpi=types.ModuleType('RPi');rpi.__path__=[];rpi.GPIO=gpio
    sys.modules['RPi']=rpi;sys.modules['RPi.GPIO']=gpio
    threading.Thread(target=poll,daemon=True).start()
    return gpio
