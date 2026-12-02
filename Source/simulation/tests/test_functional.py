"""Electrical contracts for generic analog, light and mechanical models."""
import json
import math
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import functional_models as F
import logic_models as L
from engine import Circuit,executable
from transient import Trace
from test_hardening import part,circuit


class Contract(unittest.TestCase):
    def test_editor_and_backend_schemas(self):
        script="const C=require('./Source/web/core.js');console.log(JSON.stringify(C.catalog));"
        entries=json.loads(subprocess.check_output(['node','-e',script],cwd=Path(__file__).resolve().parents[3],text=True))
        for kind,specs in {**F.SPECS,**L.SPECS}.items():
            t=next(t for t in entries if t['kind']==kind)
            self.assertEqual(t['simulation']['model'],kind)
            self.assertEqual({p['key']:(p['value'],p['min'],p['max']) for p in t['parameters'] if p['simulated']},specs)


@unittest.skipUnless(executable(),'ngspice is not installed')
class Analog(unittest.TestCase):
    def solve(self,parts,nodes=10):
        c=Circuit(circuit(parts,nodes));return c,{m['id']:m for m in c.solve()['measurements']}

    def test_source_internal_resistance_and_current_limit(self):
        _,r=self.solve([part('s','battery',[1,0],'5 V',parameters={'internalResistance':5}),part('r','resistor',[1,0],'5 Ω')])
        self.assertAlmostEqual(r['r']['voltage'],2.5,places=6)
        _,r=self.solve([part('s','supply',[1,0],'5 V',parameters={'currentLimit':.1}),part('r','resistor',[1,0],'1 Ω')])
        self.assertAlmostEqual(r['r']['current'],.1,delta=.00001)

    def test_photodiode_and_phototransistor_light_response(self):
        currents=[]
        for lux in (0,100):
            _,r=self.solve([part('s','battery',[1,0],'5 V'),part('d','photodiode',[0,1],parameters={'illuminance':lux})]);currents.append(r['d']['current'])
        self.assertAlmostEqual(currents[1]-currents[0],-.00001,places=8)
        _,r=self.solve([part('s','battery',[1,0],'5 V'),part('r','resistor',[1,2],'1 kΩ'),part('q','phototransistor',[2,0],parameters={'illuminance':100})])
        self.assertAlmostEqual(r['q']['current'],.0001,places=8)

    def test_varistor_is_symmetric(self):
        currents=[]
        for voltage in ('14 V','-14 V'):
            _,r=self.solve([part('s','battery',[1,0],voltage),part('v','varistor',[1,0],'14 V')]);currents.append(r['v']['current'])
        self.assertAlmostEqual(currents[0],.001,delta=1e-6);self.assertAlmostEqual(currents[0],-currents[1],places=9)

    def test_varicap_capacitance_changes_transient(self):
        values=[]
        for capacitance in (1e-8,1e-7):
            c=Circuit(circuit([part('s','battery',[1,0],'1 V'),part('r','resistor',[1,2],'1 kΩ'),part('d','varicap',[0,2],parameters={'capacitance':capacitance})],3))
            trace=Trace(c,{'duration':.0001,'samples':101,'parts':['d']});values.append(abs(trace.point(10)['measurements'][-1]['voltage']))
        self.assertGreater(values[0],4*values[1])

    def test_closed_loop_powered_and_virtual_opamp(self):
        for model in ('opamp','opampPowered'):
            nodes=[1,2,3] if model=='opamp' else [1,2,3,4,0]
            c,r=self.solve([part('s','battery',[4,0],'5 V'),part('in','battery',[1,0],'1 V'),part('amp',model,nodes),part('feedback','resistor',[3,2],'10 kΩ'),part('bottom','resistor',[2,0],'10 kΩ'),part('load','resistor',[3,0],'1 kΩ')])
            self.assertAlmostEqual(r['load']['voltage'],2,delta=.001)
            if model=='opampPowered':self.assertGreater(r['amp']['power'],.0048)

    def test_comparator_and_regulator_dropout(self):
        for value,high in [('1 V',False),('3 V',True)]:
            _,r=self.solve([part('s','battery',[4,0],'5 V'),part('a','battery',[1,0],value),part('b','battery',[2,0],'2 V'),part('amp','comparator',[1,2,3,4,0]),part('load','resistor',[3,0],'1 kΩ')])
            self.assertEqual(r['load']['voltage']>4,high)
        for value,expected in [('5 V',3.3),('3 V',1.8)]:
            _,r=self.solve([part('s','battery',[1,0],value),part('reg','regulator',[1,0,2],'3.3 V'),part('r','resistor',[2,0],'1 kΩ')])
            self.assertAlmostEqual(r['r']['voltage'],expected,delta=.002);self.assertGreater(r['reg']['power'],0)

    def test_generic_sensor_output_loading(self):
        _,r=self.solve([part('s','battery',[1,0],'5 V'),part('sensor','sensor',[1,0,2],parameters={'outputVoltage':1.65,'outputResistance':1000}),part('r','resistor',[2,0],'10 kΩ')])
        self.assertAlmostEqual(r['r']['voltage'],1.5,places=5)

    def test_relay_coil_activates_both_contact_paths(self):
        for voltage,on in [('0 V',False),('5 V',True)]:
            _,r=self.solve([part('s','battery',[1,0],'5 V'),part('coil','battery',[2,0],voltage),part('relay','relay',[2,0,1,3,4]),part('no','resistor',[3,0],'1 kΩ'),part('nc','resistor',[4,0],'1 kΩ')])
            self.assertEqual(r['no']['current']>.0049,on);self.assertEqual(r['nc']['current']>.0049,not on)

    def test_relay_dc_hysteresis_persists_between_solves(self):
        c=Circuit(circuit([part('s','battery',[1,0],'5 V'),part('coil','battery',[2,0],'5 V'),part('relay','relay',[2,0,1,3,4]),part('r','resistor',[3,0],'1 kΩ')],5))
        self.assertTrue(c.solve()['measurements'][2]['device']['energized'])
        c.parts[1]['value']='3 V';self.assertTrue(c.solve()['measurements'][2]['device']['energized']);self.assertGreater(c.voltage(3),4.9)
        c.parts[1]['value']='.5 V';self.assertFalse(c.solve()['measurements'][2]['device']['energized'])
        c.parts[1]['value']='3 V';self.assertFalse(c.solve()['measurements'][2]['device']['energized']);self.assertLess(c.voltage(3),.001)

    def test_motor_speed_and_startup(self):
        c,r=self.solve([part('s','battery',[1,0],'6 V'),part('m','motor',[1,0])],2)
        expected=.02*6/(10.05*.0001+.02**2)
        self.assertAlmostEqual(r['m']['device']['speed'],expected,delta=.0001)
        trace=Trace(c,{'duration':.5,'samples':101,'parts':['m']});data=trace.result()['trace']['series'][0]
        self.assertGreater(data['states']['speed'][-1],data['states']['speed'][0]+30)
        self.assertLess(data['current'][-1],max(data['current']))

    def test_fuse_heating_and_reset(self):
        data=circuit([part('s','battery',[1,0],'5 V'),part('f','fuse',[1,2],'100 mA'),part('r','resistor',[2,0],'10 Ω')],3)
        c=Circuit(data);self.assertTrue(any(w['code']=='fuse-overload' for w in c.solve()['warnings']))
        result=Trace(c,{'duration':.02,'samples':201,'parts':['f']}).result()
        self.assertTrue(result['measurements'][1]['device']['blown']);self.assertLess(abs(result['measurements'][-1]['current']),1e-8)
        self.assertGreater(Circuit(data).solve()['measurements'][-1]['current'],.49)

    def test_scr_and_triac_latch_then_release(self):
        for model in ('thyristor','triac'):
            # Gate referenced to K for SCR, MT1 for TRIAC.
            nodes=[1,2,3];gate_ref=2 if model=='thyristor' else 1
            data=circuit([part('s','battery',[1,0],'5 V'),part('gate','battery',[3,gate_ref],'3 V'),part('q',model,nodes),part('r','resistor',[2,0],'100 Ω')],4)
            c=Circuit(data);self.assertGreater(c.solve()['measurements'][-1]['current'],.049)
            c.parts[1]['value']='0 V';self.assertGreater(c.solve()['measurements'][-1]['current'],.049)
            c.parts[0]['value']='0 V';c.solve();c.parts[0]['value']='5 V'
            self.assertLess(abs(c.solve()['measurements'][-1]['current']),1e-8)

    def test_servo_averaged_pwm_and_multicolor_display(self):
        for duty,angle in [(.05,0),(.075,90),(.1,180)]:
            _,r=self.solve([part('s','battery',[1,0],'5 V'),part('pwm','battery',[2,0],f'{3.3*duty} V'),part('servo','servo',[1,0,2])])
            self.assertAlmostEqual(r['servo']['device']['angle'],angle,delta=.1)
        _,r=self.solve([part('s','battery',[1,0],'3.3 V'),part('r','resistor',[1,2],'330 Ω'),part('rgb','rgbLed',[2,0,0,0])])
        channels=r['rgb']['device']['channels'];self.assertGreater(channels[0],.1);self.assertEqual(channels[1:], [0,0])
        _,r=self.solve([part('s','battery',[1,0],'3.3 V'),part('r','resistor',[1,2],'330 Ω'),part('display','sevenSegment',[2,0,0,0,0,0,0,0,0])])
        self.assertEqual(r['display']['device']['segments'],[True,False,False,False,False,False,False,False])

    def test_hbridge_truth_table(self):
        for first,second,standby,expected in [(1,0,1,1),(0,1,1,-1),(1,1,1,0),(0,0,1,0),(1,0,0,0)]:
            nodes=[1,2,0,3,4,5,2,6,7,0,0,0,8,9]
            _,r=self.solve([part('vm','battery',[1,0],'6 V'),part('vcc','battery',[2,0],'3.3 V'),part('stby','battery',[3,0],f'{3.3*standby} V'),part('a1','battery',[4,0],f'{3.3*first} V'),part('a2','battery',[5,0],f'{3.3*second} V'),part('bridge','hbridge',nodes),part('r','resistor',[6,7],'10 Ω')],10)
            voltage=r['r']['voltage'];self.assertAlmostEqual(voltage,expected*6*10/10.55,delta=.01)

    def test_connector_pins_are_independent(self):
        _,r=self.solve([part('s','battery',[1,0],'5 V'),part('j','connector',[1,2,3,4]),part('load','resistor',[2,0],'1 kΩ')])
        self.assertLess(abs(r['load']['voltage']),1e-9)


@unittest.skipUnless(executable(),'ngspice is not installed')
class Logic(unittest.TestCase):
    def setup_logic(self,kind,inputs):
        count=L.TERMINALS[kind];parts=[part('in'+str(k),'battery',[k+1,0],f'{value} V') for k,value in enumerate(inputs)]
        parts.append(part('logic',kind,list(range(1,count+1))))
        return Circuit(circuit(parts,count+1))

    def test_all_two_input_truth_tables(self):
        tables={'and':lambda a,b:a and b,'or':lambda a,b:a or b,'nand':lambda a,b:not(a and b),'nor':lambda a,b:not(a or b),'xor':lambda a,b:a!=b,'xnor':lambda a,b:a==b}
        for kind,truth in tables.items():
            for a in (False,True):
                for b in (False,True):
                    c=self.setup_logic(kind,[3.3*a,3.3*b]);self.assertEqual(c.solve()['measurements'][-1]['device']['outputs'],[truth(a,b)])
        for a in (0,3.3):self.assertEqual(self.setup_logic('not',[a]).solve()['measurements'][-1]['device']['outputs'],[a==0])

    def test_mux_demux_decoder_and_tristate(self):
        self.assertEqual(self.setup_logic('mux',[0,3.3,3.3]).solve()['measurements'][-1]['device']['outputs'],[True])
        self.assertEqual(self.setup_logic('demux',[3.3,3.3]).solve()['measurements'][-1]['device']['outputs'],[False,True])
        self.assertEqual(self.setup_logic('decoder',[0,3.3]).solve()['measurements'][-1]['device']['outputs'],[False,False,True,False])
        c=self.setup_logic('tristate',[0,0]);c.parts += [part('pull','battery',[4,0],'1 V'),part('r','resistor',[4,3],'1 kΩ')];c.node_count=5
        c.solve();self.assertAlmostEqual(c.voltage(3),1,places=5)
        c.parts[1]['value']='3.3 V';self.assertLess(c.solve()['nodes']['3'],.2)

    def test_schmitt_hysteresis(self):
        c=self.setup_logic('schmitt',[0])
        for voltage,expected in [(0,True),(1.2,True),(2.1,False),(1.2,False),(.7,True)]:
            c.parts[0]['value']=f'{voltage} V';self.assertEqual(c.solve()['measurements'][-1]['device']['outputs'],[expected])

    def test_dc_dff_jk_and_counter_edges(self):
        c=self.setup_logic('dff',[3.3,0]);self.assertFalse(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[1]['value']='3.3 V';self.assertTrue(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[0]['value']='0 V';self.assertTrue(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[1]['value']='0 V';c.solve();c.parts[1]['value']='3.3 V';self.assertFalse(c.solve()['measurements'][-1]['device']['outputs'][0])
        c=self.setup_logic('jkff',[3.3,3.3,0]);c.solve()
        for expected in [True,False,True]:
            c.parts[2]['value']='3.3 V';self.assertEqual(c.solve()['measurements'][-1]['device']['outputs'][0],expected)
            c.parts[2]['value']='0 V';c.solve()
        c=self.setup_logic('counter',[0,0]);c.solve()
        for n in range(1,18):
            c.parts[0]['value']='3.3 V';bits=c.solve()['measurements'][-1]['device']['outputs'];self.assertEqual(sum((1<<k) for k,b in enumerate(bits) if b),n%16)
            c.parts[0]['value']='0 V';c.solve()
        c.parts[1]['value']='3.3 V';self.assertEqual(c.solve()['measurements'][-1]['device']['outputs'],[False]*4)

    def test_sr_latch_reset_dominant_and_conflict(self):
        c=self.setup_logic('srLatch',[0,0]);c.solve()
        c.parts[0]['value']='3.3 V';self.assertTrue(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[0]['value']='0 V';self.assertTrue(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[1]['value']='3.3 V';self.assertFalse(c.solve()['measurements'][-1]['device']['outputs'][0])
        c.parts[0]['value']='3.3 V';self.assertTrue(any(w['code']=='logic-conflict' for w in c.solve()['warnings']))

    def test_native_transient_flip_flop_and_counter(self):
        for kind in ('dff','counter'):
            pins=[1,2,3,4] if kind=='dff' else [2,0,3,4,5,6]
            parts=[part('data','battery',[1,0],'3.3 V'),part('clk','pulseSource',[2,0],'3.3 V',parameters={'frequency':100,'delay':.002}),part('logic',kind,pins)]
            trace=Trace(Circuit(circuit(parts,7)),{'duration':.025,'samples':251,'parts':['logic']})
            for index,expected in [(10,0),(30,1),(130,2),(230,3)]:
                bits=trace.point(index)['measurements'][-1]['device']['outputs']
                number=sum(1<<k for k,b in enumerate(bits[:4] if kind=='counter' else bits[:1]) if b)
                self.assertEqual(number,expected if kind=='counter' else int(expected>0))
