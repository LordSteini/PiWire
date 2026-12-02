"""Independent electrical and parameter-contract checks for milestone 3a."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import dc_models
from engine import Circuit,executable
from test_hardening import part,circuit


class Contract(unittest.TestCase):
    def test_editor_parameter_defaults_and_ranges_match_engine(self):
        script="const C=require('./Source/web/core.js');console.log(JSON.stringify(C.catalog.map(t=>({kind:t.kind,model:t.simulation.model,parameters:t.parameters.filter(p=>p.simulated)}))));"
        entries=json.loads(subprocess.check_output(['node','-e',script],cwd=Path(__file__).resolve().parents[3],text=True))
        for kind,specs in dc_models.SPECS.items():
            t=next(t for t in entries if t['kind']==kind)
            self.assertEqual(t['model'],kind)
            self.assertEqual({p['key']:(p['value'],p['min'],p['max']) for p in t['parameters']},specs)

    def test_invalid_new_device_parameters_name_component(self):
        for kind,value,params in [('ntc','10 kΩ',{'temperature':-273.15}),('ptc','1 kΩ',{'temperature':-200,'alpha':.1}),('pot','10 kΩ',{'position':101}),('zener','-5 V',{}),('npn','BC547',{'gain':0}),('ldr','0 Ω',{}),('mosfet','',{'threshold':-1}),('currentSource','arbitrary',{})]:
            c=Circuit(circuit([part('device',kind,list(range(dc_models.TERMINALS[kind])),value,parameters=params)],4))
            with self.assertRaisesRegex(ValueError,'device'):c.solve()
            self.assertEqual(c.snapshot()['measurements'],[])


@unittest.skipUnless(executable(),'ngspice is not installed')
class Devices(unittest.TestCase):
    def solve(self,parts,nodes=5):
        return {m['id']:m for m in Circuit(circuit(parts,nodes)).solve()['measurements']}

    def test_potentiometer_end_stops_and_loaded_divider(self):
        for position in [0,25,50,100]:
            result=self.solve([part('source','battery',[1,0],'10 V'),part('pot','pot',[1,0,2],'10 kΩ',parameters={'position':position})])
            pot=result['pot'];wiper=pot['terminals'][2]['voltage']
            self.assertAlmostEqual(wiper,result['source']['voltage']*(1-position/100),delta=2e-6)
            self.assertAlmostEqual(sum(t['current'] for t in pot['terminals']),0,places=9)
        result=self.solve([part('source','battery',[1,0],'10 V'),part('pot','pot',[1,0,2],'10 kΩ'),part('load','resistor',[2,0],'5 kΩ')])
        self.assertAlmostEqual(result['load']['voltage']/result['source']['voltage'],1/3,places=7)
        self.assertGreater(result['pot']['power'],0)
        self.assertAlmostEqual(sum(m['power'] for m in result.values()),0,places=7)

    def test_temperature_and_light_resistance(self):
        for kind,key,values,direction in [('ntc','temperature',[0,25,50],1),('ptc','temperature',[0,25,50],-1),('ldr','illuminance',[0,100,1000],1)]:
            currents=[]
            for value in values:
                result=self.solve([part('source','battery',[1,0],'5 V'),part('r',kind,[1,0],'10 kΩ',parameters={key:value})])
                currents.append(result['r']['current'])
            self.assertGreater((currents[1]-currents[0])*direction,0)
            self.assertGreater((currents[2]-currents[1])*direction,0)
        result=self.solve([part('source','battery',[1,0],'5 V'),part('r','rheostat',[1,0],'2 kΩ')])
        self.assertAlmostEqual(result['r']['current'],5/2000.05,places=9)

    def test_zener_breakdown_and_schottky_forward_drop(self):
        result=self.solve([part('source','battery',[1,0],'12 V'),part('r','resistor',[1,2],'1 kΩ'),part('z','zener',[0,2],'5.1 V')])
        self.assertGreater(-result['z']['voltage'],5);self.assertLess(-result['z']['voltage'],5.5)
        self.assertLess(result['z']['current'],0);self.assertGreater(result['z']['power'],0)
        drops=[]
        for model in ['diode','schottky']:
            result=self.solve([part('source','battery',[1,0],'5 V'),part('r','resistor',[1,2],'1 kΩ'),part('d',model,[2,0])])
            drops.append(result['d']['voltage'])
        self.assertLess(drops[1],drops[0]-.1)

    def test_bridge_rectifies_both_polarities_and_conserves_power(self):
        outputs=[]
        for voltage in ['5 V','-5 V']:
            result=self.solve([part('source','battery',[1,0],voltage),part('bridge','bridge',[1,0,2,3]),part('load','resistor',[2,3],'1 kΩ')])
            outputs.append(result['load']['voltage']);self.assertGreater(outputs[-1],3.5)
            self.assertAlmostEqual(sum(m['power'] for m in result.values()),0,places=7)
            self.assertLess(result['bridge']['current'],0,'output terminal delivers current')
            self.assertGreater(result['bridge']['power'],0,'bridge absorbs diode losses')
        self.assertAlmostEqual(*outputs,places=6)

    def test_bipolar_polarity_gain_and_terminal_currents(self):
        for kind,sign in [('npn',1),('pnp',-1)]:
            result=self.solve([part('source','battery',[1,0],f'{sign*5} V'),part('baseR','resistor',[1,2],'100 kΩ'),part('load','resistor',[1,3],'100 Ω'),part('q',kind,[2,3,0],parameters={'gain':100})])
            q=result['q'];base,collector,emitter=q['terminals']
            self.assertGreater(base['current']*sign,0);self.assertGreater(collector['current']*sign,0)
            self.assertAlmostEqual(base['current']+collector['current']+emitter['current'],0,places=9)
            self.assertGreater(collector['current']/base['current'],95);self.assertLess(collector['current']/base['current'],110)
            self.assertEqual(q['currentTerminal'],'C');self.assertEqual(q['voltageTerminals'],['C','E'])
            self.assertGreater(q['power'],0)
            self.assertAlmostEqual(sum(m['power'] for m in result.values()),0,places=7)

    def test_mosfet_threshold_polarity_and_body_diode(self):
        for kind,sign in [('mosfet',1),('pmosfet',-1)]:
            currents=[]
            for drive in [0,5]:
                result=self.solve([part('source','battery',[1,0],f'{sign*5} V'),part('gate','battery',[2,0],f'{sign*drive} V'),part('load','resistor',[1,3],'1 kΩ'),part('q',kind,[2,3,0])])
                q=result['q'];currents.append(q['current']*sign)
                self.assertEqual(q['currentTerminal'],'D');self.assertAlmostEqual(sum(t['current'] for t in q['terminals']),0,places=8)
            self.assertLess(abs(currents[0]),1e-8);self.assertGreater(currents[1],.004)
            result=self.solve([part('source','battery',[1,0],f'{-sign*5} V'),part('load','resistor',[1,3],'1 kΩ'),part('q',kind,[0,3,0])])
            self.assertLess(result['q']['current']*sign,-.003)

    def test_jfet_depletion_polarity(self):
        for kind,sign in [('njfet',1),('pjfet',-1)]:
            currents=[]
            for drive in [0,-3]:
                result=self.solve([part('source','battery',[1,0],f'{sign*5} V'),part('gate','battery',[2,0],f'{sign*drive} V'),part('load','resistor',[1,3],'100 Ω'),part('q',kind,[2,3,0])])
                currents.append(result['q']['current']*sign)
            self.assertGreater(currents[0],.003);self.assertLess(abs(currents[1]),1e-8)

    def test_editor_transistor_fixture_and_wiper_control(self):
        root=Path(__file__).resolve().parents[3]
        for position,lit in [(75,True),(100,False),(0,True)]:
            script="const C=require('./Source/web/core.js'),S=require('./Source/web/simulation-core.js');const p=C.transistorExample();p.parts.find(p=>p.kind==='pot').parameters.position="+str(position)+";console.log(JSON.stringify(S.compile(p)));"
            data=json.loads(subprocess.check_output(['node','-e',script],cwd=root,text=True));c=Circuit(data);r=c.solve()
            led=next(m for m in r['measurements'] if m['model']=='led')
            self.assertEqual(led['current']>.001,lit)
            self.assertEqual(len(r['references']),1)

    def test_current_source_direction_power_and_no_source_warning(self):
        c=Circuit(circuit([part('source','currentSource',[1,0],'5 mA'),part('load','resistor',[1,0],'1 kΩ')],2))
        result=c.solve();load=result['measurements'][1];source=result['measurements'][0]
        self.assertAlmostEqual(load['voltage'],5,places=6);self.assertAlmostEqual(source['current'],-.005,places=9)
        self.assertLess(source['power'],0);self.assertNotIn({'code':'no-source'},result['warnings'])
