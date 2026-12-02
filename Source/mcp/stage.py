"""Bundle pinned Node.js, MCP dependencies and licenses for PiWire packages."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import urllib.request
import zipfile

SOURCE = Path(__file__).resolve().parent
CACHE = SOURCE.parent / 'build' / 'mcp-stage'
VERSION = '22.23.5'
TARGETS = {
    'darwin-arm64': 'e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d',
    'darwin-x64': 'c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422',
    'linux-x64': 'c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1',
    'win-x64': '4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3',
}


def stage_runtime(target, output):
    name = f'node-v{VERSION}-{target}'
    windows = target.startswith('win-')
    asset = name + ('.zip' if windows else '.tar.gz')
    archive = CACHE / asset
    if not archive.is_file():
        temp = archive.with_suffix('.part')
        try:
            with urllib.request.urlopen(f'https://nodejs.org/dist/v{VERSION}/{asset}', timeout=60) as response:
                with temp.open('wb') as file:
                    shutil.copyfileobj(response, file)
            temp.replace(archive)
        finally:
            temp.unlink(missing_ok=True)
    with archive.open('rb') as file:
        if hashlib.file_digest(file, 'sha256').hexdigest() != TARGETS[target]:
            raise RuntimeError(f'Node.js checksum mismatch: {asset}')
    output.mkdir(parents=True, exist_ok=True)
    if windows:
        with zipfile.ZipFile(archive) as source:
            for file in ('node.exe', 'LICENSE'):
                with source.open(f'{name}/{file}') as stream:
                    (output / file).write_bytes(stream.read())
    else:
        with tarfile.open(archive, 'r:gz') as source:
            for member, file in [('bin/node', 'node'), ('LICENSE', 'LICENSE')]:
                with source.extractfile(f'{name}/{member}') as stream:
                    (output / file).write_bytes(stream.read())
        (output / 'node').chmod(0o755)


def stage_packages(target):
    folder = CACHE / target
    marker = folder / '.lock-hash'
    digest = hashlib.sha256((SOURCE / 'package-lock.json').read_bytes()).hexdigest()
    system, architecture = target.split('-')
    npm_system = 'win32' if system == 'win' else system
    native = f'resvg-js-{npm_system}-{architecture}' + ('-gnu' if system == 'linux' else '-msvc' if system == 'win' else '')
    if marker.is_file() and marker.read_text() == digest and (folder / 'node_modules' / '@resvg' / native).is_dir():
        return folder / 'node_modules'
    folder.mkdir(exist_ok=True)
    for name in ('package.json', 'package-lock.json'):
        shutil.copy2(SOURCE / name, folder / name)
    npm = shutil.which('npm')
    if not npm:
        raise RuntimeError('Building PiWire requires Node.js and npm for the bundled MCP dependencies')
    subprocess.run([npm, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund',
                    '--prefer-offline', '--cache', str(CACHE / 'npm'),
                    '--os', npm_system, '--cpu', architecture, '--libc', 'glibc'],
                   cwd=folder, check=True)
    modules = folder / 'node_modules'
    if not (modules / '@resvg' / native).is_dir():
        raise RuntimeError(f'The SVG renderer for {target} is missing from the lockfile')
    marker.write_text(digest)
    return modules


def stage(destination, targets):
    CACHE.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True)
    for file in SOURCE.glob('*.mjs'):
        if file.name != 'test.mjs':
            shutil.copy2(file, destination / file.name)
    shutil.copy2(SOURCE / 'package.json', destination / 'package.json')
    for target in targets:
        stage_runtime(target, destination / 'runtime' / target)
        # npm dotfiles are package metadata. HFS images can attach Finder flags to them.
        shutil.copytree(stage_packages(target), destination / 'node_modules', dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns('.*'))
    font = destination / 'node_modules' / '@expo-google-fonts' / 'noto-serif'
    for entry in font.iterdir():
        if entry.is_dir() and entry.name != '400Regular':
            shutil.rmtree(entry)
    for entry in font.rglob('*.png'):
        entry.unlink()


if __name__ == '__main__':
    stage(Path(sys.argv[1]).resolve(), sys.argv[2:])
