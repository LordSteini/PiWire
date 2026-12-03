const {app, net, shell} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');

const runtime=require('./update-runtime.cjs');
let activity=null;
const repository = 'LordSteini/PiWire';
const github = 'https://github.com/' + repository;
const api = 'https://api.github.com/repos/' + repository + '/releases?per_page=100';
let releases = new Map();
let download;
let downloading = false;

async function check() {
  const response = await net.fetch(api, {
    headers: {'Accept': 'application/vnd.github+json', 'User-Agent': 'PiWire'},
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Release metadata unavailable');
  const result = await response.json();
  if (!Array.isArray(result)) throw new Error('Invalid release metadata');
  releases = new Map(result
    .filter(item => item && !item.draft && !item.prerelease &&
      typeof item.tag_name === 'string' && /^v?\d+\.\d+(?:\.\d+)?$/.test(item.tag_name) && Array.isArray(item.assets))
    .map(item => [item.tag_name, item.assets.filter(asset => asset && typeof asset.name === 'string' &&
      Number.isInteger(asset.size) && asset.size > 0 && asset.size <= 500_000_000)]));
  return Array.from(releases, ([tag_name, assets]) => ({tag_name, assets: assets.map(({name}) => ({name}))}));
}

async function fetchAsset(name, tag) {
  const filename = process.platform === 'win32'
    ? /^PiWire-\d+\.\d+(?:\.\d+)?-Windows-x64(?:-Setup\.exe|\.msi|\.zip)$/
    : /^PiWire-\d+\.\d+(?:\.\d+)?-Linux-x64\.(?:deb|AppImage|tar\.gz)$/;
  const asset = releases.get(tag)?.find(asset => asset.name === name);
  if (downloading || !asset || !filename.test(name)) {
    throw new Error('Invalid release asset');
  }
  if(runtime.kind()==='unsupported')throw Error('Use an installed DEB or AppImage for in-place updates');
  if(!asset.digest||!/^sha256:[0-9a-f]{64}$/i.test(asset.digest))throw Error('This release has no verified checksum for an in-place update');
  downloading = true;activity={phase:'downloading',version:tag.replace(/^v/,''),downloaded:0,total:asset.size};
  download = undefined;
  const directory = path.join(runtime.root(),'downloads');
  const target = path.join(directory, name);
  const temporary = target + '.' + randomUUID() + '.part';
  try {
    const response = await net.fetch(github + '/releases/download/' + tag + '/' + name, {
      signal: AbortSignal.timeout(300_000),
      cache: 'no-store',
    });
    const url = new URL(response.url);
    const allowedHosts = ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'];
    if (!response.ok || url.protocol !== 'https:' || !allowedHosts.includes(url.host)) {
      throw new Error('Download unavailable');
    }
    await fs.mkdir(directory, {recursive: true});
    const file = await fs.open(temporary, 'wx');
    const hash = createHash('sha256');
    let length = 0;
    try {
      for await (const chunk of response.body) {
        length += chunk.byteLength;activity.downloaded=length;
        if (length > asset.size) throw new Error('Invalid download size');
        hash.update(chunk);
        await file.writeFile(chunk);
      }
    } finally {
      await file.close();
    }
    const digest = 'sha256:' + hash.digest('hex');
    if (length !== asset.size || (asset.digest && digest !== asset.digest.toLowerCase())) {
      throw new Error('Download verification failed');
    }
    await fs.rename(temporary, target);
    if(process.platform==='linux'&&name.endsWith('.AppImage'))await fs.chmod(target,0o755);
    download = target;activity={phase:'preparing',version:tag.replace(/^v/,'')};
    await runtime.request('prepare',{package:target,sha256:asset.digest.slice(7).toLowerCase(),version:tag.replace(/^v/,'')});
    activity=null;
  } catch(error){activity={phase:'failed',error:error.message};throw error;} finally {
    downloading = false;
    await fs.rm(temporary, {force: true});
  }
}

function showAsset() {
  if (!download) throw new Error('No update downloaded');
  shell.showItemInFolder(download);
}

module.exports = {check,fetchAsset,showAsset,status:async()=>activity||await runtime.status(),arm:runtime.arm,resumeOnLaunch:runtime.resume,confirm:()=>runtime.request('confirm')};

