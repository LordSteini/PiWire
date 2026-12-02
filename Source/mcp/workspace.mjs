import {createHash, randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {link, lstat, open, opendir, realpath, rename, stat, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import lockfile from 'proper-lockfile';

const limits = new Map([
  ['.piwire', 10_000_000], ['.piwire-symbol', 100_000], ['.py', 200_000],
  ['.svg', 20_000_000], ['.png', 16_000_000], ['.pdf', 20_000_000],
]);
const ignored = new Set(['.git', '.hg', '.svn', '.codex', '.agents', '.aws', 'node_modules', '__pycache__']);
const fold = value => process.platform === 'win32' ? value.toLowerCase() : value;
export const revision = bytes => createHash('sha256').update(bytes).digest('hex');
export const workspaceKey = directory => revision(fold(directory));
export const conflict = () => Error('REVISION_CONFLICT: Read the current revision and retry, or save to a new file.');

export async function canonicalWorkspace(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('An absolute workspace directory is required');
  const resolved = await realpath(directory);
  if (!(await stat(resolved)).isDirectory()) throw Error('Workspace must be a directory');
  return resolved;
}

function relativeParts(file) {
  if (typeof file !== 'string' || file.length > 4096) throw Error('Invalid workspace path');
  const parts = file.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || ignored.has(part.toLowerCase()) ||
        /[<>:"\\|?*\x00-\x1f]|[ .]$/.test(part) ||
        /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part)) {
      throw Error('Expected a relative workspace path with ordinary path components');
    }
  }
  return parts;
}

function extension(name) {
  const ext = path.extname(name).toLowerCase();
  if (!limits.has(ext)) throw Error('Unsupported file extension: ' + ext);
  return ext;
}

async function statIfExists(file) {
  try { return await lstat(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function workspacePath(root, parts, missingLeaf = false) {
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const info = await statIfExists(current);
    if (!info && missingLeaf && index === parts.length - 1) return current;
    if (!info) throw Error('File or directory not found in workspace');
    if (info.isSymbolicLink() || fold(await realpath(current)) !== fold(current)) throw Error('Linked workspace paths are unavailable');
    if (index < parts.length - 1 && !info.isDirectory()) throw Error('Workspace path must go through directories');
  }
  return current;
}

async function readBytes(file, limit) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw Error('File must be a regular, unlinked file within the size limit');
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const {bytesRead} = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw conflict();
    return buffer.subarray(0, offset);
  } finally { await handle.close(); }
}

// A null revision means create only. The lock also coordinates separate MCP clients.
async function commit(file, bytes, expected, limit, check) {
  if (bytes.length > limit) throw Error('File exceeds the size limit');
  let release;
  try {
    release = await lockfile.lock(file, {realpath: false, stale: 15_000, retries: {retries: 5, minTimeout: 40, maxTimeout: 250}});
  } catch (error) {
    if (error.code === 'ELOCKED') throw Error('FILE_BUSY: Another PiWire process is saving this file');
    throw error;
  }
  const temporary = path.join(path.dirname(file), '.piwire-' + randomUUID() + '.tmp');
  try {
    await check();
    const before = await statIfExists(file);
    if (before && (before.isSymbolicLink() || !before.isFile() || before.nlink !== 1)) throw Error('Invalid destination');
    if (expected === null ? !!before : !before || revision(await readBytes(file, limit)) !== expected) throw conflict();
    await writeFile(temporary, bytes, {flag: 'wx', mode: before ? before.mode & 0o777 : 0o600});
    await check();
    const current = await statIfExists(file);
    if (expected === null ? !!current : !current || revision(await readBytes(file, limit)) !== expected) throw conflict();
    // A hard link publishes a new file atomically and cannot overwrite a concurrent creation.
    if (expected === null) {
      try { await link(temporary, file); }
      catch (error) {
        if (error.code === 'EEXIST') throw conflict();
        throw error;
      }
    } else await rename(temporary, file);
    return revision(bytes);
  } finally {
    try { await unlink(temporary); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    finally { await release(); }
  }
}

// The desktop has a native file-picker grant and may save a project anywhere.
export async function saveDesktopProject(destination, text, expected) {
  const parent = await realpath(path.dirname(destination));
  const file = path.join(parent, path.basename(destination));
  const bytes = Buffer.from(text);
  return commit(file, bytes, expected, limits.get('.piwire'), async () => {});
}

export class Workspace {
  constructor(root) { this.root = root; }

  async list(directory = '', after = '', limit = 100) {
    const scan = directory ? relativeParts(directory) : [];
    const root = await workspacePath(this.root, scan);
    const entries = [];
    let visited = 0;
    const walk = async (location, prefix) => {
      for await (const entry of await opendir(location)) {
        if (++visited > 20_000) throw Error('Directory is too large to list. Choose a narrower directory.');
        try { relativeParts(entry.name); } catch { continue; }
        if (entry.isSymbolicLink()) continue;
        const name = prefix + entry.name;
        if (entry.isDirectory()) {
          const child = await workspacePath(this.root, name.split('/'));
          await walk(child, name + '/');
        } else if (entry.isFile() && name > after && limits.has(path.extname(name).toLowerCase())) {
          entries.push(name);
        }
      }
    };
    await walk(root, directory ? directory + '/' : '');
    entries.sort();
    return {files: entries.slice(0, limit), next: entries.length > limit ? entries[limit - 1] : null};
  }

  async read(name, allowed) {
    const ext = extension(name);
    if (!allowed.includes(ext)) throw Error('Unexpected file type: ' + ext);
    const parts = relativeParts(name);
    const file = await workspacePath(this.root, parts);
    const bytes = await readBytes(file, limits.get(ext));
    await workspacePath(this.root, parts);
    const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    return {path: name, text, revision: revision(bytes)};
  }

  async write(name, allowed, content, expected = null) {
    const ext = extension(name);
    if (!allowed.includes(ext)) throw Error('Unexpected destination type: ' + ext);
    const parts = relativeParts(name);
    const file = await workspacePath(this.root, parts, true);
    const bytes = Buffer.from(content);
    const next = await commit(file, bytes, expected, limits.get(ext), () => workspacePath(this.root, parts, true));
    return {path: name, revision: next};
  }

  async includesProject(file) {
    const relative = path.relative(this.root, await realpath(file));
    try {
      const segments = relativeParts(relative.split(path.sep).join('/'));
      const location = await workspacePath(this.root, segments);
      return (await lstat(location)).isFile() && fold(location) === fold(path.resolve(file));
    } catch { return false; }
  }
}
