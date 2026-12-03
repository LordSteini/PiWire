"""Datasheet frames, electrical wiring guards and real worker bus adapters."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import time
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import protocol_models as P
from engine import Circuit,executable,MODELS
from host import Host
from transient import Trace
from test_hardening import part,circuit


def i2c(kind='tempSensor',params=None,address_pin=0):
    ns=[3,0,1,2]
    if kind=='tempSensor':ns += [4,address_pin]
    if kind=='dac':ns += [4,address_pin]
    if kind=='lightSensor':ns += [address_pin]
    parts=[part('pi','pi',[1,2,0],pins=[3,5,6]),part('power','battery',[3,0],'3.3 V'),part('device',kind,ns,parameters=params or {})]
    return circuit(parts,8)


def spi(kind='adc'):
    ns=[5,5,0,3,2,1,4,0,6,7,8,9,10,11,12,13] if kind=='adc' else [5,0,1,2,3,4]
    return circuit([part('pi','pi',[1,2,3,4,0],pins=[19,21,23,24,6]),part('power','battery',[5,0],'3.3 V'),part('device',kind,ns),part('ch0','battery',[6,0],'1.65 V'),part('ch1','battery',[7,0],'.825 V')],14)


def uart():return circuit([part('pi','pi',[1,2,0],pins=[8,10,6]),part('power','battery',[3,0],'3.3 V'),part('device','uart',[3,0,2,1])],4)


class Catalog(unittest.TestCase):
    def test_every_catalog_template_has_an_explicit_contract(self):
        script="const C=require('./Source/web/core.js');console.log(JSON.stringify(C.catalog));"
        entries=json.loads(subprocess.check_output(['node','-e',script],cwd=Path(__file__).resolve().parents[3],text=True))
        for t in entries:
            self.assertIn(t['simulation']['model'],MODELS)
            self.assertEqual(t['simulation']['model']=='none',t['kind']=='custom')
            if t['kind'] in P.SPECS:
                self.assertEqual(t['simulation']['status'],'protocol')
                self.assertEqual({p['key']:(p['value'],p['min'],p['max']) for p in t['parameters']},P.SPECS[t['kind']])


@unittest.skipUnless(executable(),'ngspice is not installed')
class Peripherals(unittest.TestCase):
    def make(self,data):
        self.clock=[100.0];c=Circuit(data);c.bus.now=lambda:self.clock[0];c.solve();return c

    def transfer(self,c,**kwargs):return c.bus.transfer({'protocol':'i2c','address':0x48,**kwargs})

    def test_tmp102_conversion_negative_extended_and_address_pin(self):
        c=self.make(i2c(params={'temperature':-10.125}))
        self.assertEqual(self.transfer(c,write=[0],read=2),[0,0]);self.clock[0]+=.03
        data=self.transfer(c,write=[0],read=2);raw=(data[0]<<8)|data[1]
        self.assertEqual((raw-65536)/256,-10.125)
        self.transfer(c,write=[1,0x60,0xB0]);data=self.transfer(c,write=[0],read=2);raw=(data[0]<<8)|data[1]
        self.assertEqual(data[1]&1,1);self.assertEqual(((raw-65536)>>3)/16,-10.125)
        c=self.make(i2c(address_pin=1));self.clock[0]+=.03
        with self.assertRaises(OSError):self.transfer(c,write=[0],read=2)
        self.assertEqual(self.transfer(c,address=0x4A,write=[0],read=2),[25,0])

    def test_temperature_alarm_drives_real_open_drain_node(self):
        data=i2c(params={'temperature':90});data['parts'].append(part('pull','resistor',[3,4],'1 kΩ'))
        c=self.make(data);self.assertGreater(c.voltage(4),3)
        self.clock[0]+=.03;c.solve();self.assertLess(c.voltage(4),.4)
        self.assertTrue(c.snapshot()['measurements'][1]['device']['alert'])
        next(p for p in c.parts if p['id']=='device')['parameters']['temperature']=74;self.clock[0]+=.26;c.solve();self.assertGreater(c.voltage(4),3)

    def test_mcp4725_fast_write_output_powerdown_eeprom_and_power_cycle(self):
        c=self.make(i2c('dac'));io=lambda **kw:self.transfer(c,address=0x60,**kw)
        io(write=[0x08,0x00]);self.assertAlmostEqual(c.voltage(4),c.voltage(3)/2,delta=.00001)
        data=io(read=5);self.assertEqual((data[1]<<4)|(data[2]>>4),2048)
        io(write=[0x60,0x40,0]);self.assertEqual(io(read=1)[0]&128,0)
        with self.assertRaises(OSError):io(write=[0,0])
        self.clock[0]+=.03;self.assertEqual(io(read=1)[0]&128,128)
        io(write=[0x10,0]);self.assertLess(c.voltage(4),.001)
        c.parts[1]['value']='0 V';c.solve();c.parts[1]['value']='3.3 V';c.solve()
        self.assertAlmostEqual(c.voltage(4),c.voltage(3)/4,delta=.00001)

    def test_bh1750_modes_timing_scaling_and_address(self):
        c=self.make(i2c('lightSensor',{'illuminance':100}));io=lambda **kw:self.transfer(c,address=0x23,**kw)
        io(write=[0x10]);self.assertEqual(io(read=2),[0,0]);self.clock[0]+=.13
        self.assertEqual(io(read=2),[0,120])
        io(write=[0x21]);self.clock[0]+=.13;self.assertEqual(io(read=2),[0,240])
        self.assertFalse(c.bus.get(c.parts[2])['on'])
        io(write=[0x40]);io(write=[0x7f]);io(write=[0x10]);self.clock[0]+=.13
        self.assertEqual(io(read=2),[0,round(100*1.2*31/69)])
        c=self.make(i2c('lightSensor',address_pin=3));self.assertEqual(self.transfer(c,address=0x5C,read=2),[0,0])

    def test_ssd1306_framebuffer_windows_orientation_and_transaction_failure(self):
        c=self.make(i2c('oled'));io=lambda **kw:self.transfer(c,address=0x3C,**kw)
        io(write=[0,0x20,0,0x21,0,127,0x22,0,7,0xAF]);io(write=[0x40,255]+[0]*1023)
        state=c.bus.device(c.parts[2]);self.assertEqual(state['display'][0],255);self.assertEqual(sum(x.bit_count() for x in state['display']),8)
        io(write=[0,0xA1]);self.assertEqual(c.bus.device(c.parts[2])['display'][127],255)
        before=copy.deepcopy(c.bus.get(c.parts[2]))
        with self.assertRaises(ValueError):io(write=[0,0xA7,0x2F])
        self.assertEqual(c.bus.get(c.parts[2]),before)
        io(write=[0,0xA5]);self.assertEqual(c.bus.device(c.parts[2])['display'],[255]*1024)
        io(write=[0,0xAE]);self.assertEqual(c.bus.device(c.parts[2])['display'],[0]*1024)

    def test_mcp3008_single_differential_saturation_and_spi_modes(self):
        c=self.make(spi());c.bus.transfer({'protocol':'spi','operation':'init'})
        io=lambda data,mode=0:c.bus.transfer({'protocol':'spi','write':data,'mode':mode})
        self.assertEqual(io([1,0x80,0]),[0,2,0]);self.assertEqual(io([1,0x90,0],3),[0,1,0])
        self.assertEqual(io([1,0x00,0]),[0,1,0]);self.assertEqual(io([1,0x10,0]),[0,0,0])
        c.parts[3]['value']='3.3 V';self.assertEqual(io([1,0x80,0]),[0,3,255])
        with self.assertRaises(ValueError):io([1,0x80,0],1)

    def test_generic_register_spi_loopback_and_uart_loopback(self):
        c=self.make(i2c('i2c'));io=lambda **kw:self.transfer(c,address=0x20,**kw)
        io(write=[254,1,2,3]);self.assertEqual(io(write=[254],read=3),[1,2,3])
        c=self.make(spi('spi'));self.assertEqual(c.bus.transfer({'protocol':'spi','write':[1,128,255]}),[1,128,255])
        c=self.make(uart());out=c.bus.transfer({'protocol':'uart','write':[72,105,10]});self.assertEqual(out['written'],3)
        self.assertEqual(c.bus.transfer({'protocol':'uart','read':3})['data'],[72,105,10])

    def test_missing_power_wires_bus_collision_and_malformed_requests(self):
        for edit in ('power','wire'):
            data=i2c();data['parts'][1]['value']='0 V' if edit=='power' else '3.3 V'
            if edit=='wire':data['parts'][2]['nodes'][2]=6
            c=self.make(data)
            with self.assertRaises(OSError):self.transfer(c,write=[0],read=2)
        data=i2c();duplicate=copy.deepcopy(data['parts'][2]);duplicate['id']='other';data['parts'].append(duplicate);c=self.make(data)
        with self.assertRaisesRegex(OSError,'collide'):self.transfer(c,write=[0],read=2)
        c=self.make(i2c())
        for bad in [{'read':True},{'write':[True]},{'address':True},{'bus':True},{'read':3000}]:
            with self.assertRaises(ValueError):self.transfer(c,**bad)
        c.gpio[2]={'mode':'out','pull':'off','value':0};c.solve()
        with self.assertRaisesRegex(OSError,'held low'):self.transfer(c,write=[0],read=2)

    def run_program(self,data,code):
        host=Host();logs=''
        try:
            host.start({'circuit':data,'code':code})
            until=time.monotonic()+10
            while time.monotonic()<until:
                result=host.poll();logs+=result['console']
                if result['state']=='error':self.fail(logs)
                if result['state']=='completed':return logs
                time.sleep(.01)
            self.fail('Worker did not finish: '+logs)
        finally:host.stop()

    def test_all_default_templates_solve_and_bundled_examples_execute(self):
        root=Path(__file__).resolve().parents[3]
        script="const C=require('./Source/web/core.js'),S=require('./Source/web/simulation-core.js');console.log(JSON.stringify(C.catalog.filter(t=>t.kind!=='custom').map(t=>S.compile({version:2,title:t.kind,parts:[C.make(t.kind,0,0)],wires:[]}))));"
        documents=json.loads(subprocess.check_output(['node','-e',script],cwd=root,text=True))
        self.assertEqual(len(documents),95)
        for document in documents:
            with self.subTest(kind=document['parts'][0]['model']):
                Circuit(document).solve()
                if document['parts'][0]['model'] not in ('pi','ground','junction'):
                    Trace(Circuit(document),{'duration':.001,'samples':3,'parts':[document['parts'][0]['id']]})
        for name,expected in [('busExample','OLED: PIWIRE'),('adcExample','ADC CH0:')]:
            script="const C=require('./Source/web/core.js'),S=require('./Source/web/simulation-core.js');const p=C."+name+"();console.log(JSON.stringify({circuit:S.compile(p),code:p.simulation.code}));"
            data=json.loads(subprocess.check_output(['node','-e',script],cwd=root,text=True))
            self.assertIn(expected,self.run_program(data['circuit'],data['code']))

    def test_real_worker_smbus_and_i2c_messages(self):
        logs=self.run_program(i2c(),"from smbus2 import SMBus, i2c_msg\nfrom time import sleep\nsleep(.04)\nwith SMBus(1) as bus:\n bus.i2c_rdwr(i2c_msg.write(0x48,[0]))\n msg=i2c_msg.read(0x48,2)\n bus.i2c_rdwr(msg)\n assert list(msg)==[25,0],list(msg)\n assert bus.read_word_data(0x48,0)==25\n print('I2C worker OK')\n")
        self.assertIn('I2C worker OK',logs)

    def test_real_worker_spidev_gpiozero_adc_and_serial(self):
        logs=self.run_program(spi(),"import spidev\nfrom gpiozero import MCP3008\ns=spidev.SpiDev(0,0)\nassert s.xfer2([1,128,0])==[0,2,0]\ns.close()\na=MCP3008(channel=0)\nassert a.raw_value==512,a.raw_value\na.close()\nprint('SPI worker OK')\n")
        self.assertIn('SPI worker OK',logs)
        logs=self.run_program(uart(),"import serial\nwith serial.Serial('/dev/serial0',9600,timeout=.1) as port:\n assert port.write(b'hello\\n')==6\n assert port.readline()==b'hello\\n'\n assert port.in_waiting==0\n print('UART worker OK')\n")
        self.assertIn('UART worker OK',logs)
