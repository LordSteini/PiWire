"""Stage a native macOS preview runtime, including redistributable notices."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

root=Path(__file__).resolve().parent
runtime=root/'runtime'
runtime.mkdir(exist_ok=True)
arch=platform.machine()
manifest=json.loads((root/'python-macos.json').read_text())[arch]
with tempfile.TemporaryDirectory() as temp:
    archive=Path(temp)/'python.tar.gz'
    urllib.request.urlretrieve(manifest['url'],archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=manifest['sha256']:
        raise RuntimeError('Python runtime SHA-256 mismatch')
    with tarfile.open(archive) as package:
        package.extractall(runtime,filter='data')
python=runtime/'python/bin/python3'
subprocess.run([str(python),'-m','pip','install','--target',str(root/'vendor'),'-r',str(root/'requirements.txt')],check=True)
source=Path(shutil.which('ngspice')).resolve()
shutil.copy2(source,runtime/'ngspice')
libs=runtime/'libs';libs.mkdir(exist_ok=True)
seen={}
licenses=runtime/'licenses'
licenses.mkdir(exist_ok=True)

def preserve_notices(prefix):
    destination=licenses/prefix.parent.name
    destination.mkdir(exist_ok=True)
    for candidate in prefix.rglob('*'):
        if candidate.is_file() and candidate.name.upper().startswith(('COPYING','LICENSE','COPYRIGHT','AUTHORS','NOTICE')):
            relative=candidate.relative_to(prefix)
            target=destination/relative
            target.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(candidate,target)


def relocate(binary,is_executable=False):
    subprocess.run(['chmod','u+w',str(binary)],check=True)
    dependencies=subprocess.check_output(['otool','-L',str(binary)],text=True).splitlines()[1:]
    for line in dependencies:
        dependency=line.strip().split(' (',1)[0]
        if not dependency.startswith(('/opt/homebrew/','/usr/local/')):continue
        original=Path(dependency).resolve();name=original.name
        destination=libs/name
        if name in seen and seen[name]!=original:raise RuntimeError('Conflicting runtime library names')
        fresh=name not in seen
        seen[name]=original
        if fresh:
            shutil.copy2(original,destination)
            # Homebrew libraries live under Cellar/<package>/<version>/lib.
            cellar=next((p for p in original.parents if p.parent.parent.name=='Cellar'),None)
            if cellar:preserve_notices(cellar)
            relocate(destination)
        replacement=('@loader_path/libs/' if is_executable else '@loader_path/')+name
        subprocess.run(['install_name_tool','-change',dependency,replacement,str(binary)],check=True)
    if not is_executable:
        subprocess.run(['install_name_tool','-id','@loader_path/'+binary.name,str(binary)],check=True)
    subprocess.run(['codesign','--force','--sign','-',str(binary)],check=True)

relocate(runtime/'ngspice',True)
# Preserve ngspice's installed copyright/license files and upstream package metadata.
prefix=source.parent.parent
notices=runtime/'licenses/ngspice';notices.mkdir(parents=True,exist_ok=True)
for name in ('COPYING','AUTHORS','LICENSE','LICENSE.txt'):
    for candidate in [prefix/name,prefix/'share/doc/ngspice'/name]:
        if candidate.is_file():shutil.copy2(candidate,notices/name)
(runtime/'runtime-info.json').write_text(json.dumps({'architecture':arch,'python':manifest,'ngspice':subprocess.check_output([str(runtime/'ngspice'),'-v'],text=True)},indent=2))
if not list(notices.iterdir()):raise RuntimeError('ngspice redistribution notices are missing')
print('Staged standalone macOS runtime:',arch)
