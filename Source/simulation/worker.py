"""One disposable Python interpreter per run. GPIO backends use JSON RPC."""
import io
import json
from pathlib import Path
import sys
import threading
import traceback

sys.path.insert(0,str(Path(__file__).parent/'vendor'))
wire_in,wire_out=sys.stdin,sys.stdout
write_lock=threading.Lock()
rpc_lock=threading.Lock()


def emit(message):
    with write_lock:
        wire_out.write(json.dumps(message)+'\n');wire_out.flush()


def request(op,**data):
    with rpc_lock:
        emit({'type':'gpio','op':op,**data})
        line=wire_in.readline()
        if not line:raise RuntimeError('Simulation stopped')
        response=json.loads(line)
        if response.get('error'):raise RuntimeError(response['error'])
        return response['result']


class Console(io.TextIOBase):
    def write(self,text):
        if text:emit({'type':'console','text':text[:16000]})
        return len(text)
    def flush(self):pass


def main():
    init=json.loads(wire_in.readline())
    if init.get('workspace'):sys.path.append(init['workspace'])
    sys.stdout=sys.stderr=Console()
    from adapters.rpigpio import install
    install(request)
    from adapters.buses import install as install_buses
    install_buses(request)
    try:
        from adapters.gpiozero_factory import install as install_gpiozero
        install_gpiozero(request)
    except ImportError:
        pass  # RPi.GPIO works without the optional gpiozero distribution.
    namespace={'__name__':'__main__','__file__':'piwire_program.py'}
    try:
        exec(compile(init['code'],'piwire_program.py','exec'),namespace)
        emit({'type':'done'})
    except SystemExit as error:
        if error.code not in (None,0):emit({'type':'error','text':f'Program exited: {error.code}'})
        else:emit({'type':'done'})
    except BaseException:
        error=sys.exception()
        frames=traceback.extract_tb(error.__traceback__)
        line=error.lineno if isinstance(error,SyntaxError) else next((frame.lineno for frame in reversed(frames) if frame.filename=='piwire_program.py'),None)
        emit({'type':'error','text':traceback.format_exc(),'line':line})


if __name__=='__main__':main()
