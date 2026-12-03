"""Connect the real GPIO Zero library to the PiWire circuit, not fake devices."""
import threading
import time
from gpiozero import Device
from gpiozero.pins.mock import MockFactory, MockPWMPin


def install(request):
    class SimulationPin(MockPWMPin):
        @property
        def bcm(self):return int(self.info.name.removeprefix('GPIO'))
        def sync(self):
            request('configure',pin=self.bcm,mode='out' if self._function=='output' else 'in',
                    pull={'floating':'off','up':'up','down':'down'}[self._pull])
        def _set_function(self,value):
            super()._set_function(value);self.sync()
        def _set_pull(self,value):
            super()._set_pull(value);self.sync()
        def _set_state(self,value):
            super()._set_state(value);request('write',pin=self.bcm,value=float(value))
    class SimulationFactory(MockFactory):
        def spi(self,**kwargs):
            import spidev
            kwargs.pop('shared',None)
            if any(k.endswith('_pin') for k in kwargs):
                values={k:kwargs.pop(k,default) for k,default in [('clock_pin',11),('mosi_pin',10),('miso_pin',9),('select_pin',8)]}
                if (values['clock_pin'],values['mosi_pin'],values['miso_pin'])!=(11,10,9) or values['select_pin'] not in (8,7):raise NotImplementedError('Only hardware SPI0 pins with CE0/CE1 are modeled')
                port=0;device=0 if values['select_pin']==8 else 1
            else:port=kwargs.pop('port',0);device=kwargs.pop('device',0)
            if kwargs:raise ValueError('Unsupported SPI arguments')
            return spidev.SpiDev(port,device)
    factory=SimulationFactory(pin_class=SimulationPin)
    Device.pin_factory=factory
    def poll():
        while True:
            time.sleep(.02)
            for pin in list(factory.pins.values()):
                if pin.function!='input':continue
                try:level=request('read',pin=pin.bcm).get(str(pin.bcm),False)
                except Exception:return
                (pin.drive_high if level else pin.drive_low)()
    threading.Thread(target=poll,daemon=True).start()
    return factory
