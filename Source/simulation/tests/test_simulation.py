import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from engine import Circuit,number,read_raw,executable
from host import Host


def part(id,model,nodes,value='',**kw):return dict(id=id,name=id,kind=model,model=model,nodes=nodes,value=value,**kw)
def circuit(parts,nodes):return dict(version=1,parts=parts,nodeCount=nodes)


class Validation(unittest.TestCase):
    def test_units(self):
        self.assertEqual(number('4,7 kΩ',r'(?:Ω|ohm|Ohm)'),4700)
        self.assertEqual(number('5 V','V'),5)
        for value in ['1\n.control\nquit','NaN','1e999','1 ohm junk']:
            with self.assertRaises(ValueError):number(value,r'(?:Ω|ohm|Ohm)')
    def test_raw(self):
        raw='No. Variables: 2\nNo. Points: 1\nFlags: real\nVariables:\n 0 v(1) voltage\n 1 i(vprobe0) current\nValues:\n0 5.0\n 0.005\n'
        self.assertEqual(read_raw(raw)['vprobe0#branch'],.005)
    def test_invalid_topology(self):
        with self.assertRaises(ValueError):Circuit(circuit([part('bad','resistor',[1,999],'1k')],2))
        with self.assertRaises(ValueError):Circuit(circuit([part('bad','resistor',[1],'1k')],2))
        with self.assertRaises(ValueError):Circuit(circuit([part('bad','raw-spice',[1,0])],2))


@unittest.skipUnless(executable(),'ngspice is not installed')
class Electrical(unittest.TestCase):
    def test_divider_and_current(self):
        c=Circuit(circuit([part('supply','supply',[1,0],'5 V'),part('r1','resistor',[1,2],'1 kΩ'),part('r2','resistor',[2,0],'1 kΩ')],3))
        result=c.solve();self.assertAlmostEqual(c.voltage(2),2.5,places=3)
        self.assertAlmostEqual(result['measurements'][1]['current'],.0025,places=5)
    def test_led_and_reverse_polarity(self):
        for terminals,lit in [([2,0],True),([0,2],False)]:
            c=Circuit(circuit([part('pi','pi',[1,0],pins=[11,25]),part('r','resistor',[1,2],'330 Ω'),part('led','led',terminals)],3))
            c.gpio_request(dict(op='configure',pin=17,mode='out'))
            c.gpio_request(dict(op='write',pin=17,value=1))
            current=c.snapshot()['measurements'][-1]['current']
            self.assertEqual(current>.001,lit)
    def test_button_feedback_and_cache(self):
        c=Circuit(circuit([part('pi','pi',[1,0],pins=[16,25]),part('button','button',[1,0])],2))
        self.assertTrue(c.gpio_request(dict(op='configure',pin=23,mode='in',pull='up'))['23'])
        c.switches['button']=True;self.assertFalse(c.solve()['inputs']['23'])
        self.assertFalse(c.solve()['inputs']['23'])
    def test_overload_persists_and_unsupported(self):
        c=Circuit(circuit([part('supply','supply',[1,0],'5 V'),part('r','resistor',[1,0],'10 Ω'),part('custom','none',[2,0])],3))
        first=c.solve()['warnings'];self.assertTrue(any(w['code']=='overload' for w in first))
        self.assertEqual(c.solve()['warnings'],first)


@unittest.skipUnless(executable(),'ngspice is not installed')
class Programs(unittest.TestCase):
    def setUp(self):
        self.host=Host()
        self.drawing=circuit([part('pi','pi',[1,2,0],pins=[11,16,25]),part('r','resistor',[1,3],'330 Ω'),part('led','led',[3,0]),part('button','button',[2,0])],4)
    def tearDown(self):self.host.stop()
    def wait(self,predicate):
        until=time.monotonic()+8;console=''
        while time.monotonic()<until:
            result=self.host.poll();console+=result['console']
            if predicate(result,console):return result
            if result['state']=='error':self.fail(console)
            time.sleep(.03)
        self.fail('Timed out: '+console)
    def test_rpigpio_program_and_restart(self):
        code='import RPi.GPIO as GPIO\nGPIO.setmode(GPIO.BOARD)\nGPIO.setup(11,GPIO.OUT)\nGPIO.output(11,True)\nprint("lit")\n'
        self.host.start(dict(circuit=self.drawing,code=code))
        result=self.wait(lambda r,c:r['state']=='completed')
        self.assertGreater(result['measurements'][1]['current'],.001)
        self.host.stop();self.assertEqual(self.host.poll()['state'],'idle')
        self.host.start(dict(circuit=self.drawing,code='while True: pass'))
        self.host.stop();self.assertEqual(self.host.poll()['state'],'idle')
    def test_gpiozero_button_callback(self):
        code='from gpiozero import LED, Button\nfrom time import sleep\nled=LED(17)\nbutton=Button(23)\nbutton.when_pressed=led.on\nbutton.when_released=led.off\nprint("ready")\nwhile True: sleep(1)\n'
        self.host.start(dict(circuit=self.drawing,code=code))
        self.wait(lambda r,c:'ready' in c)
        self.host.action('switch',dict(part='button',closed=True))
        self.wait(lambda r,c:r['measurements'][1]['current']>.001)
        self.host.action('switch',dict(part='button',closed=False))
        self.wait(lambda r,c:abs(r['measurements'][1]['current'])<.00001)
    def test_pwm_gpio_state_and_unicode(self):
        code='from gpiozero import PWMLED\nfrom time import sleep\nled=PWMLED(17,initial_value=.5)\nprint("Grün • ✓")\nwhile True: sleep(1)\n'
        self.host.start(dict(circuit=self.drawing,code=code))
        result=self.wait(lambda r,c:'Grün • ✓' in c)
        pin=next(pin for pin in result['gpio'] if pin['bcm']==17)
        self.assertEqual(pin['mode'],'out')
        self.assertEqual(pin['dutyCycle'],.5)
        self.assertLess(pin['voltage'],1.66)

    def test_rpigpio_edge_callback(self):
        code='import RPi.GPIO as GPIO\nfrom time import sleep\nGPIO.setmode(GPIO.BCM)\nGPIO.setup(17,GPIO.OUT)\nGPIO.setup(23,GPIO.IN,pull_up_down=GPIO.PUD_UP)\nGPIO.add_event_detect(23,GPIO.FALLING,callback=lambda channel: GPIO.output(17,1))\nprint("ready")\nwhile True: sleep(1)\n'
        self.host.start(dict(circuit=self.drawing,code=code))
        self.wait(lambda r,c:'ready' in c)
        self.host.action('switch',dict(part='button',closed=True))
        self.wait(lambda r,c:next(m['current'] for m in r['measurements'] if m['id']=='led')>.001)

    def test_failed_circuit_can_stop_and_restart(self):
        invalid=circuit([part('r','resistor',[1,0],'not a resistance')],2)
        with self.assertRaises(ValueError):self.host.start(dict(circuit=invalid,code=''))
        self.assertEqual(self.host.action('stop',{})['state'],'idle')
        self.host.start(dict(circuit=self.drawing,code='print("recovered")'))
        self.wait(lambda r,c:'recovered' in c)

    def test_unshown_gpio_pull_up(self):
        c=Circuit(self.drawing)
        self.assertTrue(c.gpio_request(dict(op='configure',pin=2,mode='in',pull='up'))['2'])
        c.gpio_request(dict(op='configure',pin=2,mode='out'))
        self.assertTrue(c.gpio_request(dict(op='write',pin=2,value=1))['2'])

    def test_error_line_and_reset(self):
        self.host.start(dict(circuit=self.drawing,code='x=1\nraise ValueError("line two")'))
        result=self.wait(lambda r,c:r['state']=='error')
        self.assertEqual(result['errorLine'],2)
        self.host.stop()
        self.assertIsNone(self.host.poll()['errorLine'])

    def test_bundled_traffic_light_program(self):
        with tempfile.TemporaryDirectory() as directory:
            target=Path(directory)/'traffic-light.json'
            subprocess.run(['node',str(ROOT/'tests/topology.cjs'),str(target)],check=True,capture_output=True)
            drawing=json.loads(target.read_text())
        source=(ROOT.parent/'web/simulation.js').read_text()
        code=re.search(r'const simulationDefaultCode=`(.*?)`;',source,re.S)[1]
        self.host.start(dict(circuit=drawing,code=code))
        self.wait(lambda r,c:'Ready' in c)
        button=next(p['id'] for p in drawing['parts'] if p['model']=='button')
        leds=[p['id'] for p in drawing['parts'] if p['model']=='led']
        self.host.action('switch',dict(part=button,closed=True))
        result=self.wait(lambda r,c:next(m['current'] for m in r['measurements'] if m['id']==leds[0])>.001)
        self.assertLess(abs(next(m['current'] for m in result['measurements'] if m['id']==leds[2])),.00001)

    def test_python_exception(self):
        self.host.start(dict(circuit=self.drawing,code='raise ValueError("useful error")'))
        self.wait(lambda r,c:r['state']=='error' and 'useful error' in c)


if __name__=='__main__':
    if os.environ.get('PIWIRE_REQUIRE_NGSPICE') and not executable():raise SystemExit('ngspice is required in CI')
    unittest.main()
