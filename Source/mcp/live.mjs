import {createServer} from 'node:http';
import {randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {lstat, mkdir, readdir, readFile, realpath, unlink, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {workspaceKey} from './workspace.mjs';

const maxPayload = 12_000_000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const win = process.platform === 'win32';

async function privateDir(create = false) {
  const parent = win ? (process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local')) : homedir();
  const base = process.env.PIWIRE_MCP_STATE_DIR ?? path.join(parent, win ? 'PiWireMCP' : '.piwire-mcp');
  if (!path.isAbsolute(base)) throw Error('PiWire live connection directory must be absolute');
  if (create) {
    try { await mkdir(base, {mode: 0o700}); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  let stat;
  try { stat = await lstat(base); }
  catch (error) {
    if (!create && error.code === 'ENOENT') return null;
    throw error;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink() || (!win && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw Error('PiWire live connection directory is not private');
  }
  return base;
}

async function receive(source) {
  const chunks = [];
  let length = 0;
  for await (const chunk of source) {
    length += chunk.length;
    if (length > maxPayload) throw Error('Live message exceeds the size limit');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function publish(workspace) {
  const directory = await privateDir(true);
  const id = randomUUID();
  const key = workspaceKey(workspace.root);
  const marker = path.join(directory, `${key}-${id}.json`);
  const secret = randomBytes(32).toString('hex');
  const pending = new Map();
  let active = true;
  const input = createInterface({input: process.stdin});
  input.on('line', line => {
    try {
      const reply = JSON.parse(line);
      const entry = pending.get(reply.request);
      if (entry) entry(reply);
    } catch (error) { console.error(error.message); }
  });

  const server = createServer({requestTimeout: 5000, headersTimeout: 5000}, async (req, res) => {
    const header = Buffer.from(req.headers.authorization ?? '');
    const expected = Buffer.from('Bearer ' + secret);
    if (!active || req.method !== 'POST' || req.url !== '/editor' || req.headers.origin ||
        header.length !== expected.length || !timingSafeEqual(header, expected)) {
      res.writeHead(403).end();
      return;
    }
    const send = (status, data) => res.writeHead(status, {'content-type': 'application/json'}).end(JSON.stringify(data));
    if (pending.size >= 24) { send(503, {error: 'The editor is busy'}); return; }
    try {
      const {action, data} = await receive(req);
      if (!active) throw Error('Live document is no longer shared');
      if (pending.size >= 24) throw Error('The editor is busy');
      const request = randomUUID();
      const reply = await new Promise((resolve, reject) => {
        const finish = (error, value) => {
          clearTimeout(timeout);
          pending.delete(request);
          if (error) reject(error);
          else resolve(value);
        };
        const timeout = setTimeout(() => finish(Error('The editor did not respond')), 40_000);
        res.once('close', () => finish(Error('Connection closed')));
        pending.set(request, value => finish(null, value));
        process.stdout.write(JSON.stringify({request, action, data, id}) + '\n');
      });
      send(200, reply);
    } catch (error) { if (!res.destroyed) send(500, {error: error.message}); }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const end = async () => {
    if (!active) return;
    active = false;
    server.close();
    server.closeAllConnections();
    input.close();
    try { await unlink(marker); } catch (error) { if (error.code !== 'ENOENT') console.error(error.message); }
  };
  input.once('close', end);
  process.on('SIGTERM', () => { void end(); });
  process.stdout.once('error', () => { void end(); });
  try {
    await writeFile(marker, JSON.stringify({id, port: server.address().port, secret}), {flag: 'wx', mode: 0o600});
    process.stdout.write(JSON.stringify({ready: true, id}) + '\n');
  } catch (error) { await end(); throw error; }
}

export class LiveEditor {
  constructor(workspace) {
    this.workspace = workspace;
    this.session = randomUUID();
    this.runs = new Map();
  }

  async registration(id) {
    if (!uuid.test(id)) throw Error('Invalid live document ID');
    const directory = await privateDir();
    if (!directory) throw Error('Live document is no longer shared');
    const marker = path.join(directory, `${workspaceKey(this.workspace.root)}-${id}.json`);
    const stat = await lstat(marker).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!stat?.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096 ||
        (!win && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) throw Error('Live document is no longer shared');
    const record = JSON.parse(await readFile(marker, 'utf8'));
    if (record.id !== id || !/^[0-9a-f]{64}$/.test(record.secret) ||
        !Number.isInteger(record.port) || record.port < 1 || record.port > 65535) throw Error('Invalid live registration');
    return record;
  }

  async request(id, action, data = {}, timeout = 45_000) {
    const {port, secret} = await this.registration(id);
    let response;
    try {
      response = await fetch(`http://127.0.0.1:${port}/editor`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: {authorization: 'Bearer ' + secret, 'content-type': 'application/json'},
        body: JSON.stringify({action, data: {...data, session: this.session}}),
      });
    } catch { throw Error('The shared editor is unavailable'); }
    const result = await response.json();
    if (!response.ok || result.error) throw Error(result.error ?? 'The editor rejected the request');
    return result.result;
  }

  async list() {
    const directory = await privateDir();
    if (!directory) return [];
    const prefix = workspaceKey(this.workspace.root) + '-';
    const files = await readdir(directory);
    const ids = files.filter(file => file.startsWith(prefix) && file.endsWith('.json'))
      .map(file => file.slice(prefix.length, -5));
    const states = await Promise.allSettled(ids.map(async id => ({id, ...await this.request(id, 'status', {}, 1500)})));
    return states.filter(item => item.status === 'fulfilled').map(item => item.value);
  }

  async close() {
    await Promise.allSettled([...this.runs].map(async ([id, starting]) => {
      await starting.catch(() => {});
      await this.request(id, 'release_run', {}, 3000);
    }));
  }
}
