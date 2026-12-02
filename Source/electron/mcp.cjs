'use strict';

const path = require('node:path');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {createHash} = require('node:crypto');

const service = path.join(__dirname, 'mcp');
const node = path.join(service, 'runtime', process.platform === 'win32' ? 'win-x64' : 'linux-x64',
  process.platform === 'win32' ? 'node.exe' : 'node');
const worker = path.join(service, 'desktop.mjs');
const environment = () => {
  const env = {...process.env};
  delete env.NODE_OPTIONS;
  delete env.NODE_PATH;
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
};

class EditorConnection {
  share(workspace, file, dispatch, ended) {
    if (this.child) throw Error('A project is already shared');
    const child = spawn(node, [worker, 'bridge', workspace, ...(file ? [file] : [])], {env: environment(), windowsHide: true});
    this.child = child;
    let diagnostics = '';
    let id;
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-2000); });
    child.stdin.on('error', () => {});
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.revoke();
        reject(Error('The live editor service did not start'));
      }, 5000);
      child.on('error', reject);
      child.on('close', () => {
        clearTimeout(timeout);
        if (this.child === child) {
          this.child = null;
          this.id = null;
        }
        if (id) ended(id);
        else reject(Error(diagnostics.trim() || 'The live editor service did not start'));
      });
      createInterface({input: child.stdout}).on('line', async line => {
        if (this.child !== child) return;
        try {
          const message = JSON.parse(line);
          if (message.ready) {
            clearTimeout(timeout);
            id = this.id = message.id;
            resolve(id);
            return;
          }
          const result = await dispatch(message);
          if (this.child === child && child.stdin.writable) child.stdin.write(JSON.stringify({
            request: message.request, ...result,
          }) + '\n');
        } catch (error) {
          console.error(error.message);
        }
      });
    });
  }

  revoke(id) {
    if (id && id !== this.id) return;
    this.child?.stdin.end();
    this.child = null;
    this.id = null;
  }
}

function revision(text) {
  return createHash('sha256').update(text).digest('hex');
}

function desktopTools() {
  return import('./mcp/desktop.mjs');
}

module.exports = {EditorConnection, revision, desktopTools, node};
