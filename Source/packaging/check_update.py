"""Offline update-install checks inside disposable CI fixtures. Never a real user app."""
from pathlib import Path
import hashlib
import json
import os
import plistlib
import subprocess
import sys
import tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'updater'))
import manager as U

source=Path(__file__).resolve().parents[1]
version=json.loads((source/'electron/package.json').read_text())['version']


def check(kind,package,target=None):
    with tempfile.TemporaryDirectory(prefix='PiWire Update Check ') as folder:
        base=Path(folder);root=base/'private'
        if target is None:
            if kind=='mac':
                target=base/'Installed App.app';(target/'Contents').mkdir(parents=True)
                (target/'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier':'de.piwire.desktop2','CFBundleShortVersionString':'0.0.0'}))
            elif kind=='appimage':
                target=base/'Installed.AppImage';target.write_bytes(b'\x7fELF'+b'old version fixture')
            else:raise ValueError('Windows requires the disposable installed test app')
        elif kind=='windows':
            p=target/'resources/app/package.json';data=json.loads(p.read_text());data['version']='0.0.0';p.write_text(json.dumps(data))
        request={'root':str(root),'kind':kind,'target':str(target),'package':str(package),'sha256':U.digest(package),'current':'0.0.0','version':version}
        U.prepare(request);state=U.read(root);assert state['phase']=='ready'
        state=U.install(state,root)
        if kind=='mac':assert U.bundle(target)['CFBundleShortVersionString']==version
        elif kind=='windows':assert json.loads((target/'resources/app/package.json').read_text())['version']==version
        elif kind=='appimage':assert U.digest(target)==U.digest(package)
        elif kind=='deb':assert U.run(['/usr/bin/dpkg-query','-W','-f=${Version}','piwire'])==version
        state['phase']='installed';U.write(root/'pending.json',state)
        U.confirm({'root':str(root),'target':str(target),'current':version})
        assert U.read(root)['phase']=='complete'
        print('PASS: offline',kind,'package staging, identity/checksum, installed replacement and confirmation cleanup')


def deb(package):
    if os.geteuid()!=0:raise ValueError('DEB integration check is restricted to the disposable root CI job')
    with tempfile.TemporaryDirectory(prefix='PiWire Old Package ') as folder:
        base=Path(folder);control=base/'old/DEBIAN';control.mkdir(parents=True)
        control.joinpath('control').write_text('Package: piwire\nVersion: 0.0.0\nArchitecture: amd64\nMaintainer: PiWire CI\nDescription: Disposable update-test fixture\n')
        metadata=base/'old/opt/piwire/resources/app';metadata.mkdir(parents=True);metadata.joinpath('package.json').write_text('{"name":"piwire","version":"0.0.0"}')
        U.run(['/usr/bin/dpkg-deb','--build',str(base/'old'),str(base/'old.deb')])
        U.run(['/usr/bin/dpkg','--install',str(base/'old.deb')])
        check('deb',package,Path('/opt/piwire'))


if __name__=='__main__':
    kind=sys.argv[1];package=Path(sys.argv[2]).resolve()
    if kind=='deb':deb(package)
    else:check(kind,package,Path(sys.argv[3]).resolve() if len(sys.argv)>3 else None)
