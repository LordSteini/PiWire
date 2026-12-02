import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const system = {darwin: 'macos', win32: 'windows', linux: 'linux'}[process.platform];
const arch = {x64: 'x86_64', arm64: 'arm64'}[process.arch];
const root = new URL('../simulation/', import.meta.url);

export class PythonHost {
  constructor(workspace) {
    this.workspace = workspace;
    this.serial = 0;
    this.pending = new Map();
  }

  start() {
    const exe = process.platform === 'win32' ? 'python/python.exe' : 'python/bin/python3';
    const bundled = fileURLToPath(new URL(`runtime/${system}-${arch}/${exe}`, root));
    if (!existsSync(bundled)) throw Error('PiWire’s bundled Python runtime is missing');
    const env = {...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1'};
    for (const key of ['PYTHONHOME', 'PYTHONPATH', 'PYTHONSTARTUP', 'PIWIRE_NGSPICE', 'NODE_OPTIONS']) delete env[key];
    const child = spawn(bundled, ['-u', fileURLToPath(new URL('host.py', root))], {
      env, cwd: this.workspace, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    this.child = child;
    let diagnostics = '';
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-2000); });
    const fail = message => {
      if (this.child !== child) return;
      this.child = null;
      for (const request of this.pending.values()) request.reject(Error(message));
      this.pending.clear();
    };
    child.on('error', error => fail(error.message));
    child.stdin.on('error', error => fail(error.message));
    child.on('close', code => fail(diagnostics || `Simulation process exited (${code})`));
    createInterface({input: child.stdout}).on('line', line => {
      if (this.child !== child) return;
      try {
        const {id, result, error} = JSON.parse(line);
        const pending = this.pending.get(id);
        if (!pending) return;
        this.pending.delete(id);
        if (error) pending.reject(Error(error));
        else pending.resolve(result);
      } catch {
        fail('Invalid response from the simulation process');
        child.stdin.end();
      }
    });
  }

  request(action, data = {}) {
    if (!this.child) this.start();
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('Simulation request timed out'));
        this.close();
      }, action === 'transient' ? 30_000 : 15_000);
      this.pending.set(id, {
        reject: error => { clearTimeout(timeout); reject(error); },
        resolve: value => { clearTimeout(timeout); resolve(value); },
      });
      this.child.stdin.write(JSON.stringify({id, action, data}) + '\n');
    });
  }

  async close() {
    const child = this.child;
    if (!child) return;
    this.child = null;
    for (const request of this.pending.values()) request.reject(Error('Simulation closed'));
    this.pending.clear();
    // EOF gives host.py a chance to terminate the entire Python worker tree.
    child.stdin.end();
    await new Promise(resolve => {
      const done = () => { clearTimeout(timeout); resolve(); };
      const timeout = setTimeout(() => { child.kill(); resolve(); }, 20_000);
      child.once('close', done);
    });
  }
}
