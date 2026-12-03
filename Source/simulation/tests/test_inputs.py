"""Live inputs remain ephemeral, validated and observable by bus programs."""
import copy
import sys
import time
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from host import Host
from engine import executable
from test_hardening import part,circuit
from test_protocols import i2c,spi

@unittest.skipUnless(executable(),'ngspice is not installed')
class Inputs(unittest.TestCase):
    def setUp(self):self.host=Host()
    def tearDown(self):self.host.stop()
    def start(self,data,code=''):
        self.host.start({'circuit':data,'code':code,'dc':not bool(code)})
    def set(self,part,parameter,value):return self.host.action('input',{'part':part,'parameter':parameter,'value':value})

    def test_potentiometer_changes_loaded_voltage_without_mutating_source_or_gpio_state(self):
        data=circuit([part('s','battery',[1,0],'5 V'),part('pot','pot',[1,0,2],'10 kΩ')],3);original=copy.deepcopy(data)
        self.start(copy.deepcopy(data));self.assertAlmostEqual(self.host.circuit.voltage(2),2.5,delta=.001)
        result=self.set('pot','position',75)
        self.assertAlmostEqual(self.host.circuit.voltage(2),1.25,delta=.001)
        self.assertEqual(result['inputs']['pot']['position'],75);self.assertEqual(data,original)
        for value in (101,float('nan'),True):
            with self.assertRaises(ValueError):self.set('pot','position',value)
        self.assertEqual(self.host.poll()['inputs']['pot']['position'],75)
        with self.assertRaises(ValueError):self.set('s','value',9)
        with self.assertRaises(ValueError):self.set('missing','position',0)
        self.host.stop()
        with self.assertRaises(ValueError):self.set('pot','position',0)
        self.start(copy.deepcopy(data));self.assertEqual(self.host.poll()['inputs']['pot']['position'],50)

    def test_temperature_and_light_keep_conversion_intervals(self):
        self.start(i2c());c=self.host.circuit;now=[100.0];c.bus.now=lambda:now[0]
        # Reinitialize the sensor on this deterministic conversion clock.
        c.bus.state={};c.solve();now[0]+=.03;c.solve()
        self.assertEqual(c.bus.transfer({'protocol':'i2c','address':0x48,'write':[0],'read':2}),[25,0])
        self.set('device','temperature',-10.125)
        self.assertEqual(c.bus.transfer({'protocol':'i2c','address':0x48,'write':[0],'read':2}),[25,0])
        now[0]+=.3
        self.assertEqual(c.bus.transfer({'protocol':'i2c','address':0x48,'write':[0],'read':2}),[245,224])
        self.start(i2c('lightSensor'));c=self.host.circuit;now=[100.0];c.bus.now=lambda:now[0];c.bus.state={};c.solve()
        io=lambda **kw:c.bus.transfer({'protocol':'i2c','address':0x23,**kw})
        io(write=[0x10]);now[0]+=.13;self.assertEqual(io(read=2),[0,120])
        self.set('device','illuminance',200);self.assertEqual(io(read=2),[0,120])
        now[0]+=.13;self.assertEqual(io(read=2),[0,240])

    def test_real_python_worker_observes_changed_adc_input(self):
        data=spi();data['parts']=[p for p in data['parts'] if p['id'] not in ('ch0','ch1')]
        data['parts'].append(part('pot','pot',[5,0,6],'10 kΩ'))
        self.start(data,"from gpiozero import MCP3008\nfrom time import sleep\na=MCP3008(channel=0)\nfor _ in range(100):\n print('CODE',a.raw_value)\n sleep(.02)\n")
        worker=self.host.worker
        def wait_for(text):
            until=time.monotonic()+5;logs=''
            while time.monotonic()<until:
                state=self.host.poll();logs+=state['console']
                self.assertNotEqual(state['state'],'error',logs)
                if any(item in logs for item in (text if isinstance(text,tuple) else (text,))):return
                time.sleep(.01)
            self.fail(logs)
        wait_for(('CODE 511','CODE 512'));self.set('pot','position',100);wait_for('CODE 0')
        self.assertIs(worker,self.host.worker);self.assertTrue(self.host.active)
