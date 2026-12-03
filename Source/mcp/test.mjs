import assert from 'node:assert/strict';
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {Workspace, canonicalWorkspace} from './workspace.mjs';

const script = name => fileURLToPath(new URL(name, import.meta.url));

test('the installed desktop helper also works through a linked application folder', async t => {
  const {temp, root} = await setup(t);
  const linked = path.join(temp, 'Linked app');
  await symlink(path.dirname(script('desktop.mjs')), linked, process.platform === 'win32' ? 'junction' : 'dir');
  const {stdout} = await promisify(execFile)(process.execPath, [path.join(linked, 'desktop.mjs'), 'config', root, 'json']);
  const {config} = JSON.parse(stdout);
  assert.deepEqual(JSON.parse(config).mcpServers.piwire.args.slice(1), ['--workspace', root, '--read-only', '--no-python']);
});

async function setup(t) {
  const temp = await mkdtemp(path.join(tmpdir(), 'PiWire MCP test '));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const root = path.join(temp, 'Projects');
  await mkdir(root);
  return {temp, root: await canonicalWorkspace(root)};
}

async function connect(root, env, mode = {pin: '2026-07-28'}, flags = []) {
  const client = new Client({name: 'piwire-test', version: '1.0.0'}, {versionNegotiation: {mode}});
  const transport = new StdioClientTransport({command: process.execPath,
    args: [script('server.mjs'), '--workspace', root, ...flags], env});
  await client.connect(transport);
  return client;
}

test('read-only and no-Python connections enforce their independent permissions', async t => {
  const {root} = await setup(t);
  const editor = await connect(root);
  const reader = await connect(root, undefined, undefined, ['--read-only', '--no-python']);
  try {
    const created = await editor.callTool({name:'project_create', arguments:{path:'demo.piwire'}});
    assert.ok(!created.isError);
    const target = {path:'demo.piwire'};
    const read = await reader.callTool({name:'project_read', arguments:{target}});
    assert.ok(!read.isError);
    const {revision} = JSON.parse(read.content[0].text);
    const write = await reader.callTool({name:'python_write', arguments:{path:'test.py', revision:null, text:'print(1)'}});
    assert.match(write.content[0].text, /read-only/);
    const run = await reader.callTool({name:'simulation_start', arguments:{target, revision, mode:'python'}});
    assert.match(run.content[0].text, /Python execution is disabled/);
  } finally { await Promise.all([editor.close(), reader.close()]); }
});

test('filesystem scoping and concurrent revision checks across server processes', async t => {
  const {temp, root} = await setup(t);
  const filesystem = new Workspace(root);
  await mkdir(path.join(temp, 'outside'));
  await writeFile(path.join(temp, 'outside', 'secret.py'), 'private');
  await symlink(path.join(temp, 'outside'), path.join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(filesystem.read('linked/secret.py', ['.py']), /Linked/);
  await assert.rejects(filesystem.write('linked/new.py', ['.py'], 'bad'), /Linked/);
  for (const file of ['../outside/secret.py', '/etc/file.py', 'C:/outside.py', 'alternate.py:secret.py', '.git/config.py']) {
    await assert.rejects(filesystem.read(file, ['.py']), /relative/);
  }
  assert.deepEqual((await filesystem.list()).files, []);
  const {revision} = await filesystem.write('edit.py', ['.py'], 'base');
  const first = await connect(root);
  const second = await connect(root);
  try {
    assert.ok((await first.listTools()).tools.some(tool => tool.name === 'project_apply'));
    const writes = await Promise.all([first, second].map((client, index) => client.callTool({
      name: 'python_write', arguments: {path: 'edit.py', revision, text: String(index)},
    })));
    assert.equal(writes.filter(write => !write.isError).length, 1);
    assert.match(writes.find(write => write.isError).content[0].text, /REVISION_CONFLICT/);
  } finally { await Promise.all([first.close(), second.close()]); }
});

test('authenticated live bridge discovery, isolated workspaces and revocation', async t => {
  const {root, temp} = await setup(t);
  const other = path.join(temp, 'Other');
  await mkdir(other);
  const state = path.join(temp, 'Private state');
  const env = {...process.env, PIWIRE_MCP_STATE_DIR: state};
  const child = spawn(process.execPath, [script('desktop.mjs'), 'bridge', root], {env, stdio: ['pipe', 'pipe', 'inherit']});
  const exit = once(child, 'close');
  t.after(async () => { child.stdin.end(); await exit; });
  const reader = createInterface({input: child.stdout});
  const [ready] = await Promise.race([
    once(reader, 'line'), exit.then(([code]) => { throw Error('Live bridge exited (' + code + ')'); }),
  ]);
  const {id} = JSON.parse(ready);
  reader.on('line', line => {
    const {action, request} = JSON.parse(line);
    child.stdin.write(JSON.stringify({request, result: {action, title: 'Untitled', revision: '1', dirty: true}}) + '\n');
  });
  const [record] = await readdir(state);
  const {port} = JSON.parse(await readFile(path.join(state, record), 'utf8'));
  const unauthenticated = await fetch(`http://127.0.0.1:${port}/editor`, {method: 'POST'});
  assert.equal(unauthenticated.status, 403);

  const first = await connect(root, env);
  const second = await connect(other, env);
  try {
    const status = await first.callTool({name: 'editor_status', arguments: {}});
    assert.equal(status.structuredContent.documents[0].id, id);
    assert.deepEqual((await second.callTool({name: 'editor_status', arguments: {}})).structuredContent, {documents: []});
    child.stdin.end();
    await exit;
    const revoked = await first.callTool({name: 'project_read', arguments: {target: {document: id}}});
    assert.ok(revoked.isError);
    assert.match(revoked.content[0].text, /no longer shared/);
  } finally { await Promise.all([first.close(), second.close()]); }
});
