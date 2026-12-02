"""Create native installers from an already validated PiWire application."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request

SOURCE=Path(__file__).resolve().parents[1]
VERSION=json.loads((SOURCE/'electron/package.json').read_text())['version']
APPIMAGE_URL='https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage'
APPIMAGE_SHA='ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0'
RUNTIME_URL='https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64'
RUNTIME_SHA='617aa77314d57c8b8e4fae9c3f0b35af7b30d5529cb69e98f64f92510ed98a46'


def download_verified(url,destination,digest):
    if destination.is_file() and hashlib.sha256(destination.read_bytes()).hexdigest()==digest:return
    temporary=destination.with_suffix(destination.suffix+'.part')
    request=urllib.request.Request(url,headers={'User-Agent':'PiWire-build'})
    with urllib.request.urlopen(request,timeout=90) as response,temporary.open('wb') as file:shutil.copyfileobj(response,file)
    if hashlib.sha256(temporary.read_bytes()).hexdigest()!=digest:raise RuntimeError('Checksum mismatch: '+destination.name)
    temporary.replace(destination)


def windows(destination):
    from PIL import Image
    application=SOURCE/'build/windows'
    shutil.copy2(SOURCE.parent/'LICENSE',application/'PiWire-LICENSE.txt')
    icon=SOURCE/'build/PiWire.ico'
    Image.open(application/'resources/app/AppIcon.png').save(icon,format='ICO',sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
    subprocess.run(['node',str(SOURCE/'packaging/brand-windows.cjs'),str(application/'PiWire.exe'),str(icon),VERSION],check=True)
    # Delete only installed files on uninstall, preserving unknown user files.
    manifest=SOURCE/'build/uninstall-files.nsh'
    entries=list(application.rglob('*'))
    escape=lambda text:text.replace('$','$$').replace('"','$\\"')
    commands=[]
    for entry in entries:
        if entry.is_file():commands.append('Delete "$INSTDIR\\'+escape(str(entry.relative_to(application)))+'"')
    for entry in sorted((p for p in entries if p.is_dir()),key=lambda p:len(p.parts),reverse=True):
        commands.append('RMDir "$INSTDIR\\'+escape(str(entry.relative_to(application)))+'"')
    manifest.write_text('\n'.join(commands)+'\n',encoding='utf-8-sig')
    output=destination/f'PiWire-{VERSION}-Windows-x64-Setup.exe'
    compiler=shutil.which('makensis') or str(Path(os.environ.get('ProgramFiles(x86)','C:/Program Files (x86)'))/'NSIS/makensis.exe')
    subprocess.run([compiler,f'/DVERSION={VERSION}',f'/DOUTPUT={output}',f'/DAPPDIR={application}',f'/DICON={icon}',f'/DLICENSE={SOURCE.parent/"LICENSE"}',f'/DUNINSTALL_FILES={manifest}',str(SOURCE/'packaging/windows.nsi')],check=True)
    return [output]


def desktop():return '''[Desktop Entry]
Type=Application
Name=PiWire
Comment=Raspberry Pi GPIO schematic editor and DC simulator
Exec=piwire %F
Icon=piwire
Terminal=false
Categories=Development;Education;Electronics;
MimeType=application/x-piwire;
StartupWMClass=PiWire
'''


def linux(destination):
    from PIL import Image
    application=SOURCE/'build/linux'
    shutil.copy2(SOURCE.parent/'LICENSE',application/'PiWire-LICENSE.txt')
    icon=SOURCE/'build/piwire.png'
    Image.open(application/'resources/app/AppIcon.png').resize((512,512)).save(icon)
    outputs=[]
    with tempfile.TemporaryDirectory(prefix='piwire-installers-') as temp:
        temp=Path(temp);deb=temp/'deb'
        shutil.copytree(application,deb/'opt/piwire',symlinks=True)
        (deb/'usr/bin').mkdir(parents=True)
        (deb/'usr/bin/piwire').symlink_to('/opt/piwire/piwire')
        data=deb/'usr/share/applications';data.mkdir(parents=True)
        (data/'piwire.desktop').write_text(desktop())
        icons=deb/'usr/share/icons/hicolor/512x512/apps';icons.mkdir(parents=True);shutil.copy2(icon,icons/'piwire.png')
        mime=deb/'usr/share/mime/packages';mime.mkdir(parents=True)
        (mime/'piwire.xml').write_text('<?xml version="1.0" encoding="UTF-8"?><mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info"><mime-type type="application/x-piwire"><comment>PiWire project</comment><glob pattern="*.piwire"/></mime-type></mime-info>')
        sandbox=deb/'opt/piwire/chrome-sandbox'
        if sandbox.is_file():sandbox.chmod(0o4755)
        control=deb/'DEBIAN';control.mkdir()
        size=sum(p.stat().st_size for p in application.rglob('*') if p.is_file())//1024
        (control/'control').write_text(f'''Package: piwire
Version: {VERSION}
Section: education
Priority: optional
Architecture: amd64
Maintainer: Paul Steins <dev@steins-mail.de>
Installed-Size: {size}
Depends: libc6 (>= 2.35), libstdc++6, libgcc-s1, libnss3, libatk-bridge2.0-0, libgtk-3-0 | libgtk-3-0t64, libgbm1, libasound2 | libasound2t64, libx11-xcb1, libxss1, libxtst6, libdrm2, libxkbcommon0
Homepage: https://github.com/LordSteini/PiWire
Description: Raspberry Pi GPIO schematic editor and DC simulator
 Draw circuits and test Python GPIO programs offline with bundled Python
 and ngspice. Includes GPIO Zero and an RPi.GPIO compatibility adapter.
''')
        for name in ['postinst','postrm']:
            file=control/name;file.write_text('#!/bin/sh\nset -e\nif command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database -q || true; fi\nif command -v update-mime-database >/dev/null 2>&1; then update-mime-database /usr/share/mime || true; fi\n');file.chmod(0o755)
        package=destination/f'PiWire-{VERSION}-Linux-x64.deb'
        subprocess.run(['dpkg-deb','--root-owner-group','--build',str(deb),str(package)],check=True);outputs.append(package)
        appdir=temp/'PiWire.AppDir';(appdir/'usr/lib').mkdir(parents=True)
        shutil.copytree(application,appdir/'usr/lib/piwire',symlinks=True)
        (appdir/'usr/lib/piwire/chrome-sandbox').unlink(missing_ok=True)
        (appdir/'usr/bin').mkdir(parents=True)
        (appdir/'usr/bin/piwire').symlink_to('../lib/piwire/piwire')
        (appdir/'piwire.desktop').write_text(desktop())
        shutil.copy2(icon,appdir/'piwire.png');(appdir/'.DirIcon').symlink_to('piwire.png')
        launcher=appdir/'AppRun'
        launcher.write_text('''#!/bin/sh
APPDIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
export APPDIR
if [ "${1:-}" = --mcp ]; then
  shift
  MCP="$APPDIR/usr/lib/piwire/resources/app/mcp"
  exec "$MCP/runtime/linux-x64/node" "$MCP/server.mjs" "$@"
fi
exec "$APPDIR/usr/lib/piwire/piwire" "$@"
''')
        launcher.chmod(0o755)
        tool=SOURCE/'build/appimagetool-x86_64.AppImage'
        download_verified(APPIMAGE_URL,tool,APPIMAGE_SHA)
        tool.chmod(0o755)
        runtime=SOURCE/'build/appimage-runtime-x86_64'
        download_verified(RUNTIME_URL,runtime,RUNTIME_SHA)
        shutil.copy2(SOURCE/'packaging/APPIMAGE-RUNTIME-LICENSE.txt',appdir/'usr/lib/piwire/AppImage-Runtime-LICENSE.txt')
        (appdir/'usr/lib/piwire/AppImage-Runtime-Source.json').write_text(json.dumps({'source':'https://github.com/AppImage/type2-runtime/tree/fedfad51acc2860b2916a1eef32ba4a500ff31ef','asset':RUNTIME_URL,'sha256':RUNTIME_SHA},indent=2))
        output=destination/f'PiWire-{VERSION}-Linux-x64.AppImage'
        subprocess.run([str(tool),'--appimage-extract-and-run','--runtime-file',str(runtime),str(appdir),str(output)],env={**os.environ,'ARCH':'x86_64'},check=True);output.chmod(0o755);outputs.append(output)
    return outputs


if __name__=='__main__':
    destination=Path(sys.argv[2]).resolve();destination.mkdir(parents=True,exist_ok=True)
    for output in (windows if sys.argv[1]=='windows' else linux)(destination):print('Packaged:',output)
