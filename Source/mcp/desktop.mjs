import {realpathSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publish} from './live.mjs';
import {Workspace, canonicalWorkspace, revision, saveDesktopProject} from './workspace.mjs';

export {revision, saveDesktopProject};

export function connectionConfig(workspace, client, executable = process.execPath, appImage = process.env.APPIMAGE, permissions = {}) {
  const command = appImage && process.platform === 'linux' ? appImage : executable;
  const args = [...(command === appImage
    ? ['--appimage-extract-and-run', '--mcp']
    : [fileURLToPath(new URL('./server.mjs', import.meta.url))]), '--workspace', workspace];
  if (permissions.access !== 'edit') args.push('--read-only');
  if (permissions.python !== true) args.push('--no-python');
  const quote = value => process.platform === 'win32'
    ? "'" + value.replaceAll("'", "''") + "'"
    : "'" + value.replaceAll("'", "'\\''") + "'";
  const launch = [command, ...args].map(quote).join(' ');
  if (client === 'codex') return 'codex mcp add piwire -- ' + launch;
  if (client === 'claude') return 'claude mcp add --transport stdio piwire -- ' + launch;
  if (client === 'json') return JSON.stringify({mcpServers: {piwire: {command, args}}}, null, 2);
  throw Error('Unsupported MCP client');
}

export async function saveNewInWorkspace(root, relative, text) {
  const workspace = new Workspace(await canonicalWorkspace(root));
  const result = await workspace.write(relative, ['.piwire'], text);
  return {file: path.join(workspace.root, ...relative.split('/')), revision: result.revision};
}

async function main() {
  const [, , action, target, document, access, python] = process.argv;
  if (action === 'config') {
    console.log(JSON.stringify({config: connectionConfig(target, document, undefined, undefined, {access, python: python === "true"})}));
    return;
  }
  if (action === 'bridge') {
    const workspace = new Workspace(await canonicalWorkspace(target));
    if (document && !await workspace.includesProject(document)) throw Error('The open project is outside the chosen workspace.');
    await publish(workspace);
    return;
  }
  if (action === 'save' || action === 'save-new') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const {text, expected, relative} = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const result = action === 'save-new'
      ? await saveNewInWorkspace(target, relative, text)
      : {revision: await saveDesktopProject(target, text, expected)};
    console.log(JSON.stringify(result));
    return;
  }
  throw Error('Unknown PiWire desktop helper command');
}

function invokedDirectly() {
  if (!process.argv[1]) return false;
  try { return fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); }
  catch { return false; }
}

if (invokedDirectly()) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
