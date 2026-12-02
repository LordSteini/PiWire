"""Analytical time-domain comparisons and lifecycle/transport contracts."""
import json
import math
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import extended_models
from engine import Circuit,executable
from transient import Trace,read_frames
from host import Host
from test_hardening import part,circuit


def rc(initial=0):return circuit([part('source','battery',[1,0],'5 V'),part('r','resistor',[1,2],'1 kΩ'),part('c','capacitor',[2,0],'10 µF',parameters={'initialVoltage':initial})],3)


class Validation(unittest.TestCase):
    def test_schemas_and_model_assignment_match_editor(self):
        script="const C=require('./Source/web/core.js');console.log(JSON.stringify(C.catalog));"
        entries=json.loads(subprocess.check_output(['node','-e',script],cwd=Path(__file__).resolve().parents[3],text=True))
        for kind,specs in extended_models.SPECS.items():
            t=next(t for t in entries if t['kind']==kind)
            self.assertEqual(t['simulation']['model'],kind)
            self.assertEqual({p['key']:(p['value'],p['min'],p['max']) for p in t['parameters'] if p['simulated']},specs)

    def test_bad_trace_options_never_launch_solver(self):
        for options in [{'duration':True},{'duration':float('nan')},{'duration':0},{'samples':True},{'samples':2002},{'initial':1},{'parts':[['bad']]},{'parts':[]},{'parts':['c','c']},{'switches':{'source':True}},{'switches':{'x':'false'}},{'unknown':0}]:
            with patch('transient.subprocess.run') as run:
                with self.assertRaises((ValueError,TypeError)):Trace(Circuit(rc()),options)
                run.assert_not_called()

    def test_malformed_transient_results(self):
        for text in ['', 'Flags: complex\nVariables:\n0 time time\nValues:\n0 0']:
            with self.assertRaises((ValueError,TypeError)):read_frames(text)


@unittest.skipUnless(executable(),'ngspice is not installed')
class Electrical(unittest.TestCase):
    def test_rc_charging_and_cursor_are_analytical(self):
        trace=Trace(Circuit(rc()),{'duration':.05,'samples':101,'parts':['c']})
        data=trace.result()['trace'];tau=1000.05*10e-6
        for t,v in zip(data['time'],data['series'][0]['voltage']):self.assertAlmostEqual(v,5*(1-math.exp(-t/tau)),delta=.0002)
        middle=trace.point(20);self.assertAlmostEqual(middle['time'],.01,places=10)
        self.assertAlmostEqual(middle['measurements'][-1]['voltage'],5*(1-math.exp(-.01/tau)),delta=.0002)
        self.assertLess(trace.point(0)['measurements'][-1]['voltage'],.01)

    def test_initial_energy_discharges_without_source(self):
        c=Circuit(circuit([part('r','resistor',[1,0],'1 kΩ'),part('c','elco',[1,0],'10 µF',parameters={'initialVoltage':2})],2))
        data=Trace(c,{'duration':.03,'samples':61,'parts':['c']}).result()
        for t,v in zip(data['trace']['time'],data['trace']['series'][0]['voltage']):self.assertAlmostEqual(v,2*math.exp(-t/.01),delta=.0002)
        self.assertFalse(any(w['code']=='no-source' for w in data['warnings']))

    def test_bias_initialization_starts_charged(self):
        trace=Trace(Circuit(rc()),{'duration':.01,'initial':False,'parts':['c']})
        self.assertAlmostEqual(trace.result()['trace']['series'][0]['voltage'][0],5,places=6)

    def test_rl_current_growth(self):
        c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('r','resistor',[1,2],'100 Ω'),part('l','inductor',[2,0],'100 mH',parameters={'seriesResistance':.1})],3))
        data=Trace(c,{'duration':.005,'samples':101,'parts':['l']}).result()['trace'];r=100.15;tau=.1/r
        for t,current in zip(data['time'],data['series'][0]['current']):self.assertAlmostEqual(current,5/r*(1-math.exp(-t/tau)),delta=2e-6)

    def test_sine_and_pulse(self):
        for kind,params in [('acSupply',{'frequency':50}),('pulseSource',{'frequency':50,'dutyCycle':25})]:
            c=Circuit(circuit([part('source',kind,[1,0],'5 V',parameters=params),part('r','resistor',[1,0],'1 kΩ')],2))
            data=Trace(c,{'duration':.04,'samples':401,'parts':['r']}).result()['trace'];v=data['series'][0]['voltage']
            if kind=='acSupply':
                self.assertAlmostEqual(max(v),5*math.sqrt(2)*1000/1000.05,delta=.002)
                self.assertAlmostEqual(min(v),-5*math.sqrt(2)*1000/1000.05,delta=.002)
            else:
                self.assertGreater(v[20],4.99);self.assertLess(abs(v[100]),1e-8)

    def test_transformer_preserves_isolated_secondary(self):
        c=Circuit(circuit([part('source','acSupply',[1,0],'5 V',parameters={'frequency':50}),part('t','transformer',[1,0,2,3],parameters={'ratio':2,'primaryInductance':1,'windingResistance':.1}),part('load','resistor',[2,3],'1 kΩ')],4))
        self.assertEqual(len(c.references),1,'secondary has its own reference')
        data=Trace(c,{'duration':.04,'samples':401,'parts':['load']}).result()['trace']
        self.assertAlmostEqual(max(data['series'][0]['voltage']),5*math.sqrt(2)/2,delta=.03)

    def test_dependent_sources(self):
        for kind,value,expected in [('vcvs','2 V/V',2),('vccs','2 mS',-2),('ccvs','2 kΩ',2),('cccs','2 A/A',-2)]:
            control=part('control','currentSource',[2,0],'1 mA') if kind in ('ccvs','cccs') else part('control','battery',[2,0],'1 V')
            c=Circuit(circuit([control,part('gain',kind,[1,0,2,0],value),part('load','resistor',[1,0],'1 kΩ')],3))
            result=c.solve();load=result['measurements'][-1]
            # CCCS: 1 mA control gives 2 mA output; CCVS: 1 mA × 2 kΩ.
            self.assertAlmostEqual(load['voltage'],expected,delta=.001)

    def test_both_poles_and_normally_closed_button(self):
        for model,nodes in [('dpst',[1,2,1,3]),('dpdt',[1,2,0,1,3,0])]:
            c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('s',model,nodes),part('r1','resistor',[2,0],'1 kΩ'),part('r2','resistor',[3,0],'1 kΩ')],4))
            self.assertLess(abs(c.solve()['measurements'][-1]['current']),1e-8)
            c.switches['s']=True;result=c.solve();self.assertGreater(result['measurements'][-1]['current'],.0049);self.assertGreater(result['measurements'][-2]['current'],.0049)
        c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('s','closedButton',[1,2]),part('r','resistor',[2,0],'1 kΩ')],3))
        self.assertGreater(c.solve()['measurements'][-1]['current'],.0049);c.switches['s']=True;self.assertLess(c.solve()['measurements'][-1]['current'],1e-8)

    def test_host_cursor_stop_failure_and_restart(self):
        host=Host()
        try:
            r=host.action('transient',{'circuit':rc(),'options':{'parts':['c'],'samples':101}})
            self.assertEqual(r['state'],'completed');self.assertFalse(r['active']);self.assertIsNone(host.worker)
            early=host.action('trace_point',{'index':20});self.assertEqual(host.poll()['time'],early['time'])
            host.action('stop',{});self.assertEqual(host.poll()['measurements'],[])
            with self.assertRaises(ValueError):host.action('trace_point',{'index':20})
            with self.assertRaises(ValueError):host.action('transient',{'circuit':rc(),'options':{'duration':0}})
            self.assertIsNone(host.circuit);self.assertIsNone(host.trace)
            self.assertTrue(host.start({'circuit':rc(),'code':'','dc':True})['active'])
        finally:host.stop()

    def test_saved_editor_rc_fixture(self):
        root=Path(__file__).resolve().parents[3]
        script="const C=require('./Source/web/core.js'),S=require('./Source/web/simulation-core.js');console.log(JSON.stringify(S.compile(C.rcExample())));"
        # Build through the same topology compiler used by the desktop and MCP.
        compiled=json.loads(subprocess.check_output(['node','-e',script],cwd=root,text=True))
        capacitor=next(p['id'] for p in compiled['parts'] if p['model']=='capacitor')
        trace=Trace(Circuit(compiled),{'parts':[capacitor]}).result()
        self.assertGreater(trace['trace']['series'][0]['voltage'][-1],4.9)
