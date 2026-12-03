"""Exercise installed/extracted release artifacts without host Python/ngspice."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
import time

SOURCE=Path(__file__).resolve().parents[1]


def windows(installer):
    import winreg
    with tempfile.TemporaryDirectory(prefix='PiWire Install Check ') as temporary:
        application=Path(temporary)/'Installed App'
        subprocess.run(f'"{installer}" /S /D={application}',check=True)
        if not (application/'PiWire.exe').is_file():raise RuntimeError('The installer did not install PiWire')
        subprocess.run([sys.executable,str(SOURCE/'simulation/check_bundle.py'),str(application)],check=True)
        subprocess.run([sys.executable,str(SOURCE/'mcp/check_bundle.py'),str(application)],check=True)
        registry=r'Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire'
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,registry,0,winreg.KEY_READ|winreg.KEY_WOW64_64KEY) as key:
            if winreg.QueryValueEx(key,'InstallLocation')[0]!=str(application):raise RuntimeError('Incorrect installer registration')
        subprocess.run([sys.executable,str(SOURCE/'packaging/check_update.py'),'windows',str(installer),str(application)],check=True)
        note=application/'keep-user-file.txt';note.write_text('This is not an installed program file.')
        subprocess.run([str(application/'Uninstall.exe'),'/S'],check=True)
        until=time.monotonic()+30
        while (application/'PiWire.exe').exists() and time.monotonic()<until:time.sleep(.1)
        if (application/'PiWire.exe').exists():raise RuntimeError('Uninstall did not remove PiWire')
        if not note.is_file():raise RuntimeError('Uninstall removed a user-created file')
        print('PASS: Windows installer, bundled simulation, registration and uninstall preserving user files')


def linux(deb,appimage):
    with tempfile.TemporaryDirectory(prefix='PiWire Packages ') as temporary:
        root=Path(temporary)
        subprocess.run(['dpkg-deb','-x',str(deb),str(root/'deb')],check=True)
        subprocess.run([sys.executable,str(SOURCE/'simulation/check_bundle.py'),str(root/'deb/opt/piwire')],check=True)
        subprocess.run([sys.executable,str(SOURCE/'mcp/check_bundle.py'),str(root/'deb/opt/piwire')],check=True)
        if not (root/'deb/usr/share/applications/piwire.desktop').is_file():raise RuntimeError('Desktop integration is missing')
        subprocess.run([str(appimage),'--appimage-extract'],cwd=root,check=True,stdout=subprocess.DEVNULL)
        subprocess.run([sys.executable,str(SOURCE/'simulation/check_bundle.py'),str(root/'squashfs-root/usr/lib/piwire')],check=True)
        subprocess.run([sys.executable,str(SOURCE/'mcp/check_bundle.py'),str(appimage)],check=True)
        subprocess.run([str(SOURCE/'simulation/runtime/linux-x86_64/python/bin/python3'),str(SOURCE/'packaging/check_update.py'),'appimage',str(appimage)],check=True)
        print('PASS: DEB and AppImage extraction, desktop integration and bundled simulation')


if __name__=='__main__':
    if sys.argv[1]=='windows':windows(Path(sys.argv[2]).resolve())
    else:linux(Path(sys.argv[2]).resolve(),Path(sys.argv[3]).resolve())
