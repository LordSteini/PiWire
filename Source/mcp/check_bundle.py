"""Exercise PiWire through the packaged stdio MCP server and bundled runtimes."""
import base64
import hashlib
import json
import os
from pathlib import Path
import platform
import queue
import subprocess
import sys
import tempfile
import threading
import time


class Stdio:
    def __init__(self, command, workspace):
        env = {key: value for key, value in os.environ.items()
               if not key.startswith(('PIWIRE_', 'PYTHON', 'NODE_', 'DYLD_'))}
        env.pop('DISPLAY', None)
        env.pop('WAYLAND_DISPLAY', None)
        env['PATH'] = str(Path(os.environ.get('SystemRoot', 'C:/Windows')) / 'System32') if os.name == 'nt' else '/usr/bin:/bin'
        self.process = subprocess.Popen([*command, '--workspace', str(workspace)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf-8', cwd=workspace, env=env)
        self.sequence = 0
        self.responses = queue.Queue()

        def reader():
            for line in self.process.stdout:
                self.responses.put(line)
            self.responses.put(None)

        threading.Thread(target=reader, daemon=True).start()

    def send(self, method, params, notify=False):
        self.sequence += 1
        message = {'jsonrpc': '2.0', 'method': method, 'params': params}
        if not notify:
            message['id'] = self.sequence
        self.process.stdin.write(json.dumps(message) + '\n')
        self.process.stdin.flush()
        if notify:
            return None
        while True:
            try:
                line = self.responses.get(timeout=45)
            except queue.Empty as error:
                raise RuntimeError(f'MCP did not respond to {method}') from error
            if line is None:
                raise RuntimeError(f'MCP exited during {method}')
            response = json.loads(line)
            if response.get('id') == self.sequence:
                if 'error' in response:
                    raise RuntimeError(response['error'])
                return response['result']

    def call(self, name, args, *, error=None, result=False):
        reply = self.send('tools/call', {'name': name, 'arguments': args})
        if error is not None:
            assert reply.get('isError') and error in reply['content'][0]['text'], reply
            return None
        assert not reply.get('isError'), reply
        return reply if result else reply['structuredContent']

    def close(self):
        self.process.stdin.close()
        try:
            assert self.process.wait(timeout=25) == 0
        finally:
            if self.process.poll() is None:
                self.process.kill()
                self.process.wait()
            self.process.stdout.close()


def launch_command(base):
    if base.suffix == '.AppImage':
        return [str(base), '--appimage-extract-and-run', '--mcp']
    if (base / 'server.mjs').is_file():
        return [shutil_which_node(), str(base / 'server.mjs')]
    if base.suffix == '.app':
        root = base / 'Contents/Resources/mcp'
        target = 'darwin-arm64' if platform.machine() == 'arm64' else 'darwin-x64'
    else:
        root = base / 'resources/app/mcp'
        target = 'win-x64' if os.name == 'nt' else 'linux-x64'
    return [str(root / 'runtime' / target / ('node.exe' if os.name == 'nt' else 'node')), str(root / 'server.mjs')]


def shutil_which_node():
    from shutil import which
    node = which('node')
    if not node:
        raise RuntimeError('Source test requires Node.js')
    return node


def check(base):
    command = launch_command(base)
    with tempfile.TemporaryDirectory(prefix='PiWire MCP check ') as folder:
        workspace = Path(folder).resolve()
        mcp = Stdio(command, workspace)
        try:
            initialized = mcp.send('initialize', {'protocolVersion': '2025-11-25', 'capabilities': {},
                'clientInfo': {'name': 'piwire-package-check', 'version': '1'}})
            assert initialized['serverInfo']['name'] == 'piwire'
            mcp.send('notifications/initialized', {}, notify=True)
            assert len(mcp.send('tools/list', {})['tools']) >= 20
            assert mcp.call('simulation_runtime', {})['ngspice']
            assert mcp.call('editor_status', {}) == {'documents': []}
            filename = 'Traffic light.piwire'
            target = {'target': {'path': filename}}
            mcp.call('project_create', {'path': filename, 'template': 'traffic_light'})
            project = mcp.call('project_read', target)
            parts = project['project']['parts']
            resistor = next(part for part in parts if part['kind'] == 'resistor')
            button = next(part for part in parts if part['kind'] == 'button')
            green = [part for part in parts if part['kind'] == 'led'][-1]
            program = '# Verified through MCP\n' + project['project']['simulation']['code']
            mcp.call('python_write', {'path': 'program.py', 'revision': None, 'text': program})
            assert mcp.call('file_read', {'path': 'program.py'})['text'] == program
            edits = [
                {'op': 'update_part', 'id': resistor['id'], 'changes': {'value': '470 Ω'}},
                {'op': 'set_program', 'code': program},
            ]
            revision = mcp.call('project_apply', {**target, 'revision': project['revision'], 'operations': edits})['revision']
            result = mcp.call('project_read', target)
            assert result['project']['simulation']['code'] == program
            assert next(part for part in result['project']['parts'] if part['id'] == resistor['id'])['value'] == '470 Ω'
            mcp.call('project_apply', {**target, 'revision': project['revision'], 'operations': edits}, error='REVISION_CONFLICT')
            mcp.call('project_apply', {**target, 'revision': revision, 'operations': [
                {'op': 'set_title', 'title': 'Invalid batch'},
                {'op': 'add_wire', 'a': {'part': 'missing', 'pin': '0'}, 'b': {'part': 'missing', 'pin': '1'}},
            ]}, error='Invalid wire')
            assert mcp.call('project_read', target)['revision'] == revision
            assert mcp.call('project_geometry', target)['parts'][0]['ports']
            mcp.call('project_create', {'path': '../outside.piwire'}, error='relative')
            mcp.call('project_export', {**target, 'output': 'schematic.pdf', 'format': 'pdf'})
            assert (workspace / 'schematic.pdf').read_bytes().startswith(b'%PDF')
            mcp.call('project_export', {**target, 'output': 'schematic.svg', 'format': 'svg'})
            assert (workspace / 'schematic.svg').read_text(encoding='utf-8').startswith('<svg')
            mcp.call('project_export', {**target, 'output': 'schematic.png', 'format': 'png'})

            def image(args):
                content = mcp.call('render', args, result=True)['content'][0]
                assert content['type'] == 'image' and content['mimeType'] == 'image/png'
                png = base64.b64decode(content['data'])
                assert png.startswith(b'\x89PNG\r\n\x1a\n')
                return hashlib.sha256(png).digest()

            image(target)
            mcp.call('simulation_start', {**target, 'revision': revision, 'mode': 'dc'})
            assert mcp.call('simulation_poll', target)['active'] is True
            mcp.call('simulation_stop', target)
            lamp_target={'target':{'path':'Lamp.piwire'}}
            mcp.call('project_create',{'path':'Lamp.piwire','template':'lamp'})
            lamp=mcp.call('project_read',lamp_target)
            lamp_revision=lamp['revision']
            contact=next(p for p in lamp['project']['parts'] if p['kind']=='switch')
            off=mcp.call('simulation_start',{**lamp_target,'revision':lamp_revision,'mode':'dc'})
            assert off['active'] and off['gpio']==[] and off['measurements'][-1]['brightness']==0
            before_lamp=image({**lamp_target,'simulation':True})
            on=mcp.call('simulation_switch',{**lamp_target,'part':contact['id'],'closed':True})
            assert on['measurements'][-1]['brightness']>.98
            assert abs(on['measurements'][-1]['current']-6/36.15)<1e-6
            assert image({**lamp_target,'simulation':True})!=before_lamp
            mcp.call('simulation_stop',lamp_target)
            assert mcp.call('simulation_poll',lamp_target)['measurements']==[]
            unsupported=mcp.call('project_apply',{**lamp_target,'revision':lamp_revision,'operations':[{'op':'add_part','kind':'custom','x':0,'y':0}]})
            mcp.call('simulation_start',{**lamp_target,'revision':unsupported['revision'],'mode':'dc'},error='No simulation model')
            mcp.call('render',{**lamp_target,'simulation':True},error='Start a simulation')
            print('PASS: packaged Pi-free lamp, active DC session, current/brightness, stop and blocked partial simulation')
            transistor_target={'target':{'path':'Transistor.piwire'}}
            mcp.call('project_create',{'path':'Transistor.piwire','template':'transistor'})
            transistor=mcp.call('project_read',transistor_target)
            tstate=mcp.call('simulation_start',{**transistor_target,'revision':transistor['revision'],'mode':'dc'})
            q=next(m for m in tstate['measurements'] if m['model']=='npn')
            assert q['currentTerminal']=='C' and q['voltageTerminals']==['C','E']
            assert len(q['terminals'])==3 and q['current']>.001
            image({**transistor_target,'simulation':True})
            mcp.call('simulation_stop',transistor_target)
            print('PASS: packaged transistor template, multi-terminal currents and rendered simulation')
            rc_target={'target':{'path':'RC.piwire'}}
            mcp.call('project_create',{'path':'RC.piwire','template':'rc'})
            rc=mcp.call('project_read',rc_target);cap=next(p['id'] for p in rc['project']['parts'] if p['kind']=='capacitor')
            tstate=mcp.call('simulation_transient',{**rc_target,'revision':rc['revision'],'options':{'duration':.05,'samples':101,'parts':[cap]}})
            assert tstate['state']=='completed' and not tstate['active']
            assert tstate['trace']['series'][0]['voltage'][-1]>4.9
            early=mcp.call('simulation_trace_point',{**rc_target,'index':20})
            assert abs(next(m['voltage'] for m in early['measurements'] if m['id']==cap)-3.1605)<.001
            csv=mcp.call('simulation_trace_csv',rc_target)['csv']
            rows=csv.strip().split('\r\n');assert len(rows)==102 and 'voltage [V]' in rows[0]
            assert abs(float(rows[21].split(',')[1])-3.1605)<.001
            image({**rc_target,'simulation':True});mcp.call('simulation_stop',rc_target)
            mcp.call('simulation_trace_csv',rc_target,error='Calculate a time-domain run first')
            mcp.call('simulation_trace_point',{**rc_target,'index':20},error='Start the simulation')
            print('PASS: packaged native time-domain trace, cursor, measured render and stop cleanup')
            bus_target={'target':{'path':'Bus.piwire'}}
            mcp.call('project_create',{'path':'Bus.piwire','template':'bus'})
            bus=mcp.call('project_read',bus_target)
            mcp.call('simulation_start',{**bus_target,'revision':bus['revision'],'mode':'dc'})
            before_bus=image({**bus_target,'simulation':True})
            response=mcp.call('simulation_bus',{**bus_target,'request':{'protocol':'i2c','address':0x48,'write':[0],'read':2}})
            assert response['result']==[25,0],response
            mcp.call('simulation_bus',{**bus_target,'request':{'protocol':'i2c','address':0x3C,'write':[0,0xAF]}})
            mcp.call('simulation_bus',{**bus_target,'request':{'protocol':'i2c','address':0x3C,'write':[0x40,255]}})
            display=next(m['device']['display'] for m in mcp.call('simulation_poll',bus_target)['measurements'] if m['model']=='oled')
            assert any(display) and image({**bus_target,'simulation':True})!=before_bus
            mcp.call('simulation_stop',bus_target)
            mcp.call('simulation_bus',{**bus_target,'request':{'protocol':'i2c','address':0x48,'read':2}},error='Start a live simulation')
            print('PASS: packaged functional I2C transactions, temperature registers, OLED rendering and stop cleanup')
            adc_target={'target':{'path':'ADC.piwire'}}
            mcp.call('project_create',{'path':'ADC.piwire','template':'adc'});adc=mcp.call('project_read',adc_target)
            pot=next(p['id'] for p in adc['project']['parts'] if p['kind']=='pot')
            mcp.call('simulation_start',{**adc_target,'revision':adc['revision'],'mode':'dc'})
            mcp.call('simulation_bus',{**adc_target,'request':{'protocol':'spi','operation':'init','bus':0,'device':0}})
            changed=mcp.call('simulation_input',{**adc_target,'part':pot,'parameter':'position','value':100})
            assert changed['inputs'][pot]['position']==100
            sample=mcp.call('simulation_bus',{**adc_target,'request':{'protocol':'spi','write':[1,128,0]}})
            assert sample['result']==[0,0,0],sample
            assert mcp.call('project_read',adc_target)['revision']==adc['revision']
            mcp.call('simulation_stop',adc_target)
            print('PASS: measured CSV and ephemeral live ADC input through packaged MCP')
            mcp.call('simulation_start', {**target, 'revision': revision, 'mode': 'python', 'program': 'program.py'})

            def wait(predicate):
                until = time.monotonic() + 10
                while time.monotonic() < until:
                    state = mcp.call('simulation_poll', target)
                    assert state['state'] != 'error', state
                    if predicate(state):
                        return state
                    time.sleep(.04)
                raise AssertionError('The traffic light did not reach the expected electrical state')

            def high(state, bcm):
                return any(row['bcm'] == bcm and row['high'] for row in state['gpio'])

            wait(lambda state: high(state, 22))
            before = image({**target, 'simulation': True})
            mcp.call('simulation_switch', {**target, 'part': button['id'], 'closed': True})
            pressed = wait(lambda state: high(state, 17) and not high(state, 22))
            assert abs(next(m['current'] for m in pressed['measurements'] if m['id'] == green['id'])) < 0.00001
            assert image({**target, 'simulation': True}) != before
            mcp.call('simulation_switch', {**target, 'part': button['id'], 'closed': False})
            wait(lambda state: high(state, 22))
            mcp.call('simulation_reset', target)
            assert mcp.call('simulation_poll', target)['state'] == 'idle'
            assert 'schematic.pdf' in mcp.call('workspace_list', {})['files']
            # Disconnect with a Python loop still running.
            mcp.call('simulation_start', {**target, 'revision': revision, 'mode': 'python'})
        finally:
            mcp.close()
    print('PASS: packaged stdio MCP, revisions, renders and real interactive GPIO simulation')


if __name__ == '__main__':
    check(Path(sys.argv[1]).resolve())
