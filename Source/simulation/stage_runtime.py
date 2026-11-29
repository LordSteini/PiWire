"""Build a self-contained, headless ngspice/Python runtime for the current host."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

ROOT=Path(__file__).resolve().parent
NGSPICE_URL='https://downloads.sourceforge.net/project/ngspice/ng-spice-rework/47/ngspice-47.tar.gz'
NGSPICE_SHA='894e649651f1838a14095e5a5439e7d3aa63e87ede14d283173fda4fcdef675f'
FLAGS=['--without-x','--with-readline=no','--disable-openmp','--disable-debug','--disable-nls']


def target():
    system={'darwin':'macos','win32':'windows','linux':'linux'}.get(sys.platform)
    machine={'amd64':'x86_64','aarch64':'arm64'}.get(platform.machine().lower(),platform.machine().lower())
    key=f'{system}-{machine}'
    if key not in json.loads((ROOT/'python-runtimes.json').read_text()):raise RuntimeError(f'Unsupported runtime target: {key}')
    return key


def download(url,path,sha):
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==sha:return
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url,timeout=90) as response,path.open('wb') as output:shutil.copyfileobj(response,output)
            if hashlib.sha256(path.read_bytes()).hexdigest()!=sha:raise RuntimeError(f'Checksum mismatch: {path.name}')
            return
        except Exception:
            if attempt==3:raise
            time.sleep(attempt+1)


def main():
    key=target();runtime=ROOT/'runtime'/key;runtime.mkdir(parents=True,exist_ok=True)
    source_dir=runtime/'sources';source_dir.mkdir(exist_ok=True)
    python_spec=json.loads((ROOT/'python-runtimes.json').read_text())[key]
    info_path=runtime/'runtime-info.json'
    if info_path.is_file():
        info=json.loads(info_path.read_text())
        python_path=runtime/('python/python.exe' if os.name=='nt' else 'python/bin/python3')
        spice_path=runtime/('ngspice.exe' if os.name=='nt' else 'ngspice')
        if info.get('target')==key and info.get('python')==python_spec and info.get('ngspice',{}).get('sha256')==NGSPICE_SHA and info.get('ngspice',{}).get('configure')==FLAGS and python_path.is_file() and spice_path.is_file() and (ROOT/'vendor/gpiozero/__init__.py').is_file():
            if os.name=='nt':bundle_windows_dlls(spice_path,runtime)
            print('Reusing verified runtime sources/build:',key)
            return
    cache=ROOT.parent/'build/downloads';cache.mkdir(parents=True,exist_ok=True)
    python_archive=cache/f'python-{key}.tar.gz'
    download(python_spec['url'],python_archive,python_spec['sha256'])
    with tarfile.open(python_archive) as archive:archive.extractall(runtime,filter='data')
    python=runtime/('python/python.exe' if os.name=='nt' else 'python/bin/python3')
    subprocess.run([str(python),'-m','pip','install','--no-deps','--target',str(ROOT/'vendor'),'-r',str(ROOT/'requirements.txt')],check=True)
    archive_path=source_dir/'ngspice-47.tar.gz'
    download(NGSPICE_URL,archive_path,NGSPICE_SHA)
    with tempfile.TemporaryDirectory(prefix='piwire-ngspice-') as temporary:
        temporary=Path(temporary)
        with tarfile.open(archive_path) as archive:archive.extractall(temporary,filter='data')
        source=temporary/'ngspice-47';prefix=temporary/'installed'
        env=os.environ.copy()
        if sys.platform in ('linux','win32'):env['LDFLAGS']=env.get('LDFLAGS','')+' -static-libstdc++ -static-libgcc'
        if sys.platform=='darwin':
            env['MACOSX_DEPLOYMENT_TARGET']='13.0'
            env['CFLAGS']=env.get('CFLAGS','')+' -O2 -mmacosx-version-min=13.0'
        if os.name=='nt':
            shell=shutil.which('bash')
            if not shell:raise RuntimeError('Build Windows runtimes with MSYS2 MINGW64 and make/gcc installed')
            # MSYS paths avoid drive-letter colons in configure/make prefixes.
            posix=lambda value:subprocess.check_output(['cygpath','-u',str(value)],text=True).strip()
            subprocess.run([shell,'./configure',f'--prefix={posix(prefix)}',*FLAGS,'--host=x86_64-w64-mingw32'],cwd=source,env=env,check=True)
        else:subprocess.run(['./configure',f'--prefix={prefix}',*FLAGS],cwd=source,env=env,check=True)
        subprocess.run(['make',f'-j{min(os.cpu_count() or 2,4)}'],cwd=source,env=env,check=True)
        subprocess.run(['make','install'],cwd=source,env=env,check=True)
        name='ngspice.exe' if os.name=='nt' else 'ngspice'
        shutil.copy2(prefix/'bin'/name,runtime/name)
        notices=runtime/'licenses/ngspice';notices.mkdir(parents=True,exist_ok=True)
        for item in source.iterdir():
            if item.is_file() and item.name.upper().startswith(('COPYING','LICENSE','AUTHORS','NOTICE')):shutil.copy2(item,notices/item.name)
        if not list(notices.iterdir()):raise RuntimeError('Missing ngspice redistribution notices')
        if os.name=='nt':bundle_windows_dlls(runtime/name,runtime)
        elif sys.platform=='darwin':
            dependencies=subprocess.check_output(['otool','-L',str(runtime/name)],text=True)
            if '/opt/homebrew/' in dependencies or '/usr/local/' in dependencies:raise RuntimeError('Headless ngspice unexpectedly links non-system libraries')
            subprocess.run(['codesign','--force','--sign','-',str(runtime/name)],check=True)
        else:
            dependencies=subprocess.check_output(['ldd',str(runtime/name)],text=True)
            allowed=('linux-vdso','libc.so','libstdc++.so','libgcc_s.so','libm.so','libpthread.so','libdl.so','librt.so','ld-linux')
            if any(line.strip() and not any(name in line for name in allowed) for line in dependencies.splitlines()):raise RuntimeError('Unexpected Linux ngspice dependencies: '+dependencies)
    (runtime/'runtime-info.json').write_text(json.dumps({'target':key,'python':python_spec,'ngspice':{'version':'47','url':NGSPICE_URL,'sha256':NGSPICE_SHA,'configure':FLAGS}},indent=2))
    print('Staged standalone runtime:',key)


def bundle_windows_dlls(executable,destination,seen=None):
    import re
    seen=seen or set()
    output=subprocess.check_output(['objdump','-p',str(executable)],text=True)
    for name in re.findall(r'DLL Name:\s*(\S+)',output):
        if name.lower() in seen:continue
        seen.add(name.lower())
        resolved=next((str(Path(folder)/name) for folder in os.get_exec_path() if (Path(folder)/name).is_file()),None)
        if resolved and 'mingw' in resolved.lower():
            copied=destination/Path(resolved).name;shutil.copy2(resolved,copied)
            bundle_windows_dlls(copied,destination,seen)
    # The complete upstream source and exact build flags are included beside
    # the binaries; MinGW runtime exceptions/licenses are retained separately.
    mingw=Path(shutil.which('gcc')).parent.parent
    notices=destination/'licenses/mingw';notices.mkdir(parents=True,exist_ok=True)
    for root in [mingw/'share/licenses',mingw/'share/doc']:
        if root.is_dir():
            for item in root.rglob('*'):
                if item.is_file() and item.name.upper().startswith(('COPYING','LICENSE','COPYRIGHT')):
                    target=notices/item.relative_to(root);target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(item,target)


if __name__=='__main__':main()
