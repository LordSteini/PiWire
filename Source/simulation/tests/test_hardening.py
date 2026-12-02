"""Regression circuits for completeness, floating references and failed sessions."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine
from engine import Circuit,executable
from host import Host


def part(id,model,nodes,value='',**extra):return dict(id=id,name=id,model=model,kind=model,nodes=nodes,value=value,**extra)
def circuit(parts,nodes):return dict(version=1,parts=parts,nodeCount=nodes)
def lamp_drawing(voltage='6 V',power=1):return circuit([part('battery','battery',[1,3],voltage),part('switch','switch',[1,2]),part('lamp','lamp',[2,3],'6 V',parameters={'ratedPower':power})],4)


class Validation(unittest.TestCase):
    def test_unsupported_is_blocked_before_solver(self):
        c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('transistor','none',[1,2,0])],3))
        with patch.object(engine.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'transistor'):c.solve()
            run.assert_not_called()
        self.assertEqual(c.snapshot()['measurements'],[])
        self.assertEqual(c.snapshot()['nodes'],{})

    def test_invalid_values_identify_component(self):
        for model,value in [('resistor','0 Ω'),('resistor','-1 kΩ'),('resistor','1\n.control\nquit'),('battery','oops'),('lamp','0 V')]:
            c=Circuit(circuit([part('the-part',model,[1,0],value)],2))
            with self.assertRaisesRegex(ValueError,'the-part'):c.preflight()

    def test_shorted_source_is_blocked(self):
        with self.assertRaisesRegex(ValueError,'shorted'):Circuit(circuit([part('battery','battery',[0,0],'6 V')],1)).solve()

    def test_malformed_topology_and_parameters(self):
        bad=[None,[],{'version':1,'parts':[None],'nodeCount':1},circuit([part('x',[],[0])],1),circuit([part('x','pi',[1,0],pins=[11,11])],2),circuit([part('x','resistor',[True,0],'1 Ω')],2),circuit([part('x','lamp',[1,0],'6 V',parameters={'ratedPower':True})],2)]
        for data in bad:
            with self.assertRaises(ValueError):Circuit(data)
        for rating in [-1,0,.0001,100001]:
            c=Circuit(circuit([part('lamp','lamp',[1,0],'6 V',parameters={'ratedPower':rating})],2))
            with self.assertRaises(ValueError):c.preflight()

    def test_failed_values_clear_old_readings_without_solver(self):
        c=Circuit(lamp_drawing());c.values={'v(1)':6};c.measurements=[{'id':'lamp','current':1}];c.cache='old'
        c.parts[-1]['value']='invalid'
        with self.assertRaises(ValueError):c.solve()
        self.assertEqual(c.snapshot()['measurements'],[]);self.assertEqual(c.snapshot()['nodes'],{})

    def test_circuit_copies_input(self):
        data=lamp_drawing();c=Circuit(data);data['parts'][0]['value']='bad';c.preflight()


@unittest.skipUnless(executable(),'ngspice is not installed')
class Electrical(unittest.TestCase):
    def test_lamp_open_closed_and_reopened(self):
        c=Circuit(lamp_drawing())
        self.assertEqual(c.solve()['measurements'][-1]['brightness'],0)
        c.switches['switch']=True;on=c.solve()['measurements'][-1]
        expected=6/(36+.1+.05)
        self.assertAlmostEqual(on['current'],expected,places=7)
        self.assertAlmostEqual(on['power'],expected**2*36,places=7)
        self.assertGreater(on['brightness'],.98)
        self.assertAlmostEqual(c.voltage(3),0,places=10)
        c.switches['switch']=False;self.assertEqual(c.solve()['measurements'][-1]['brightness'],0)

    def test_lamp_power_changes_electrical_load(self):
        currents=[]
        for rating in [1,2]:
            c=Circuit(lamp_drawing(power=rating));c.switches['switch']=True;currents.append(c.solve()['measurements'][-1]['current'])
        self.assertGreater(currents[1],currents[0]*1.98)

    def test_lamp_overload_and_cache(self):
        c=Circuit(lamp_drawing('12 V'));c.switches['switch']=True
        first=c.solve();self.assertIn({'code':'lamp-overload','part':'lamp'},first['warnings'])
        self.assertEqual(c.solve(),first)

    def test_independent_floating_circuits(self):
        c=Circuit(circuit([part('a','battery',[1,2],'5 V'),part('ra','resistor',[1,2],'1 kΩ'),part('b','battery',[3,4],'12 V'),part('rb','resistor',[3,4],'2 kΩ')],5))
        result=c.solve();self.assertEqual(len(result['references']),2)
        self.assertAlmostEqual(result['measurements'][1]['current'],5/1000.05,places=7)
        self.assertAlmostEqual(result['measurements'][3]['current'],12/2000.05,places=7)
        self.assertAlmostEqual(c.voltage(2),0,places=10);self.assertAlmostEqual(c.voltage(4),0,places=10)

    def test_explicit_ground_uses_no_automatic_reference(self):
        c=Circuit(circuit([part('a','battery',[1,0],'5 V'),part('r','resistor',[1,0],'1 kΩ')],2))
        self.assertEqual(c.solve()['references'],[])

    def test_all_switch_variants(self):
        for model in ['switch','button','closedSwitch','changeover']:
            terminals=[1,2,0] if model=='changeover' else [1,2]
            c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('contact',model,terminals),part('r','resistor',[2,0],'1 kΩ')],3))
            initial=c.solve()['measurements'][-1]['current'];c.switches['contact']=True;actuated=c.solve()['measurements'][-1]['current']
            if model=='closedSwitch':self.assertGreater(initial,actuated*1000)
            else:self.assertGreater(actuated,initial*1000)

    def test_meter_polarity_and_branch_current(self):
        c=Circuit(circuit([part('source','battery',[1,0],'5 V'),part('a','ammeter',[1,2]),part('r','resistor',[2,0],'1 kΩ'),part('v','voltmeter',[0,2])],3))
        result=c.solve()['measurements'];self.assertAlmostEqual(result[1]['current'],result[2]['current'],places=9);self.assertLess(result[-1]['voltage'],-4.99)

    def test_solver_failure_discards_previous_measurements(self):
        c=Circuit(lamp_drawing());c.solve();c.switches['switch']=True
        with patch.object(engine.subprocess,'run',side_effect=subprocess.TimeoutExpired('ngspice',5)):
            with self.assertRaisesRegex(RuntimeError,'5 seconds'):c.solve()
        self.assertEqual(c.snapshot()['measurements'],[]);self.assertEqual(c.snapshot()['nodes'],{})
        self.assertGreater(c.solve()['measurements'][-1]['brightness'],.98)

    def test_incomplete_raw_results_are_rejected(self):
        c=Circuit(lamp_drawing())
        with patch.object(engine,'read_raw',return_value={'v(1)':6}):
            with self.assertRaisesRegex(RuntimeError,'incomplete'):c.solve()
        self.assertEqual(c.snapshot()['measurements'],[])

    def test_dc_session_and_blank_code_need_no_worker(self):
        host=Host()
        try:
            for extra in [{'dc':True,'code':'raise Exception("must not run")'},{'code':'   '}]:
                result=host.start(dict(circuit=lamp_drawing(),**extra));self.assertTrue(result['active']);self.assertEqual(result['state'],'running');self.assertIsNone(host.worker)
                self.assertGreater(host.action('switch',{'part':'switch','closed':True})['measurements'][-1]['brightness'],.98)
                with self.assertRaises(ValueError):host.action('switch',{'part':'switch','closed':'false'})
                host.action('stop',{});self.assertFalse(host.poll()['active']);self.assertEqual(host.poll()['measurements'],[])
                with self.assertRaises(ValueError):host.action('switch',{'part':'switch','closed':True})
        finally:host.stop()

    def test_host_poll_failure_clears_session_and_recovers(self):
        host=Host()
        try:
            host.start({'circuit':lamp_drawing(),'code':'','dc':True})
            with patch.object(host.circuit,'solve',side_effect=RuntimeError('solver failed')):
                result=host.poll()
            self.assertEqual(result['state'],'error');self.assertFalse(result['active']);self.assertEqual(result['measurements'],[])
            self.assertNotIn('nodes',result)
            result=host.start({'circuit':lamp_drawing(),'code':'','dc':True});self.assertTrue(result['active'])
        finally:host.stop()

    def test_real_editor_topology_without_ground(self):
        script="const C=require('./Source/web/core.js'),S=require('./Source/web/simulation-core.js');console.log(JSON.stringify(S.compile(C.lampExample())));"
        compiled=json.loads(subprocess.check_output(['node','-e',script],cwd=ROOT.parent.parent,text=True))
        c=Circuit(compiled);c.switches[compiled['parts'][1]['id']]=True
        self.assertGreater(c.solve()['measurements'][-1]['brightness'],.98)
