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
        def spi(self,**kwargs):raise NotImplementedError('SPI devices are not simulated yet')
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
