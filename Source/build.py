#!/usr/bin/env python3
"""Build PiWire 2: python3 build.py mac|mac-dev|windows|linux. No third-party Python packages."""
import os, sys, pathlib, subprocess, shutil, urllib.request, zipfile, hashlib, plistlib, tempfile, re, platform as host_platform
base=pathlib.Path(__file__).resolve().parent
platform=sys.argv[1] if len(sys.argv)>1 else 'mac'
variant=sys.argv[2] if platform=='mac-dev' and len(sys.argv)>2 else ''
if variant and not re.fullmatch(r'[a-z0-9-]+',variant):
 raise SystemExit('Invalid local build name')
build_root=pathlib.Path(os.environ.get('PIWIRE_MAC_BUILD_OUTPUT', base/'build')) if platform.startswith('mac') else base/'build'
out=build_root.resolve()/(platform+'-'+variant if variant else platform)
out.mkdir(parents=True,exist_ok=True)
if platform in ('mac','mac-dev'):
 development=platform=='mac-dev'
 targets=['macos-'+host_platform.machine()] if development else ['macos-arm64','macos-x86_64']
 for target in targets:
  runtime=base/'simulation/runtime'/target
  if not (runtime/'python/bin/python3').is_file() or not (runtime/'ngspice').is_file() or not (base/'simulation/vendor/gpiozero/__init__.py').is_file():
   raise SystemExit('Incomplete bundled runtime for '+target+'. Stage runtimes with simulation/stage_runtime.py before building.')
 name=('PiWire Test'+(' '+variant.capitalize() if variant else '')) if development else 'PiWire'
 app=out/(name+'.app')/'Contents';(app/'MacOS').mkdir(parents=True,exist_ok=True);(app/'Resources').mkdir(exist_ok=True)
 thumbnail=app/'PlugIns/PiWireThumbnail.appex/Contents'
 (thumbnail/'MacOS').mkdir(parents=True,exist_ok=True)
 (thumbnail/'Resources').mkdir(exist_ok=True)
 for arch in ['arm64','x86_64']:
  subprocess.run(['swiftc',str(base/'mac.swift'),str(base/'mac-updates.swift'),str(base/'mac-simulation.swift'),str(base/'mac-mcp.swift'),'-module-cache-path',str(base/'build/cache'),'-target',arch+'-apple-macosx13.0','-framework','Cocoa','-framework','WebKit','-o',str(out/arch)],check=True)
  subprocess.run(['swiftc','-parse-as-library','-module-name','PiWireThumbnail',str(base/'mac-thumbnail.swift'),
                  '-module-cache-path',str(base/'build/cache'),'-target',arch+'-apple-macosx13.0',
                  '-Xlinker','-e','-Xlinker','_NSExtensionMain','-o',str(out/('thumbnail-'+arch))],check=True)
 subprocess.run(['lipo','-create',str(out/'arm64'),str(out/'x86_64'),'-output',str(app/'MacOS/PiWire2')],check=True)
 shutil.copy(base/'Info.plist',app/'Info.plist');shutil.copy(base/'AppIcon.icns',app/'Resources/AppIcon.icns');shutil.copytree(base/'web',app/'Resources/web',dirs_exist_ok=True)
 shutil.copytree(base/'updater',app/'Resources/updater',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
 shutil.copy(base/'packaging/PiWireDocument.icns',app/'Resources/PiWireDocument.icns')
 shutil.rmtree(app/'Resources/simulation',ignore_errors=True)
 shutil.copytree(base/'simulation',app/'Resources/simulation',ignore=shutil.ignore_patterns('__pycache__','tests','.empty'))
 mcp_targets=['darwin-arm64' if host_platform.machine()=='arm64' else 'darwin-x64'] if development else ['darwin-arm64','darwin-x64']
 subprocess.run([sys.executable,str(base/'mcp/stage.py'),str(app/'Resources/mcp'),*mcp_targets],check=True)
 for name in ('Beispiel-LED.piwire','Beispiel-Ampel.piwire','Beispiel-Lampe.piwire','Beispiel-Transistor.piwire','Beispiel-RC.piwire','Beispiel-Motor.piwire','Beispiel-Zaehler.piwire','Beispiel-I2C.piwire','Beispiel-ADC.piwire'):
  shutil.copy2(base/name,app/'Resources'/name)
 shutil.copy(base.parent/'LICENSE',app/'Resources/PiWire-LICENSE.txt')
 shutil.copy(base.parent/'docs/simulation.md',app/'Resources/Simulation-Guide.md')
 shutil.copy(base.parent/'docs/mcp.md',app/'Resources/MCP-Guide.md')
 info=plistlib.loads((app/'Info.plist').read_bytes())
 if development:
  identifier=info['CFBundleIdentifier']+'.local'+('.'+variant if variant else '')
  info.update(CFBundleIdentifier=identifier,CFBundleName=name,CFBundleDisplayName=name,PiWireLocalBuild=True)
  (app/'Info.plist').write_bytes(plistlib.dumps(info,sort_keys=False))
 thumbnail_info={
  'CFBundleIdentifier':info['CFBundleIdentifier']+'.thumbnail',
  'CFBundleName':'PiWire Thumbnail', 'CFBundlePackageType':'XPC!', 'CFBundleExecutable':'PiWireThumbnail',
  'CFBundleShortVersionString':info['CFBundleShortVersionString'], 'CFBundleVersion':info['CFBundleVersion'],
  'LSMinimumSystemVersion':info['LSMinimumSystemVersion'],
  'NSExtension':{
   'NSExtensionPointIdentifier':'com.apple.quicklook.thumbnail',
   'NSExtensionPrincipalClass':'PiWireThumbnail.ThumbnailProvider',
   'NSExtensionAttributes':{'QLSupportedContentTypes':['de.piwire.project'],'QLThumbnailMinimumDimension':32},
  },
 }
 (thumbnail/'Info.plist').write_bytes(plistlib.dumps(thumbnail_info))
 shutil.copy(base/'web/core.js',thumbnail/'Resources/core.js')
 subprocess.run(['lipo','-create',str(out/'thumbnail-arm64'),str(out/'thumbnail-x86_64'),
                 '-output',str(thumbnail/'MacOS/PiWireThumbnail')],check=True)
 subprocess.run(['xattr','-cr',str(app.parent)],check=True)
 subprocess.run(['codesign','--force','--sign','-','--entitlements',
                 str(base/'packaging/thumbnail-entitlements.plist'),str(thumbnail.parent)],check=True)
 subprocess.run(['codesign','--force','--deep','--sign','-',str(app.parent)],check=True)
 subprocess.run([sys.executable,str(base/'simulation/check_bundle.py'),str(app.parent)],check=True)
 subprocess.run([sys.executable,str(base/'mcp/check_bundle.py'),str(app.parent)],check=True)
 if development:
  print('Built:',app.parent)
  sys.exit(0)
 with (app/'Info.plist').open('rb') as plist:
  version=plistlib.load(plist)['CFBundleShortVersionString']
 image=out/f'PiWire-{version}-macOS-universal.dmg'
 with tempfile.TemporaryDirectory(dir=out) as temp:
  temp=pathlib.Path(temp)
  stage=temp/'image'
  stage.mkdir()
  subprocess.run(['ditto','--norsrc','--noextattr','--noacl',str(app.parent),str(stage/'PiWire.app')],check=True)
  subprocess.run(['xattr','-cr',str(stage/'PiWire.app')],check=True)
  subprocess.run(['codesign','--verify','--deep','--strict',str(stage/'PiWire.app')],check=True)
  (stage/'Applications').symlink_to('/Applications',target_is_directory=True)
  shutil.copyfile(base/'packaging/layout.dsstore',stage/'.DS_Store')
  shutil.copyfile(base/'packaging/background.png',stage/'.background.png')
  subprocess.run(['hdiutil','create','-srcfolder',str(stage),'-volname','PiWire','-fs','HFS+','-format','UDZO','-ov','-o',str(image)],check=True)
 print('Disk image:',image)

elif platform in ['windows','linux']:
 runtime=base/'simulation/runtime'/('windows-x86_64' if platform=='windows' else 'linux-x86_64')
 python=runtime/('python/python.exe' if platform=='windows' else 'python/bin/python3')
 if not python.is_file() or not (runtime/('ngspice.exe' if platform=='windows' else 'ngspice')).is_file():raise SystemExit('Incomplete bundled runtime: '+str(runtime))
 target='win32-x64' if platform=='windows' else 'linux-x64';version='45.3.1';name=f'electron-v{version}-{target}.zip';url=f'https://github.com/electron/electron/releases/download/v{version}/'
 expected={'windows':'d92d1aa4700e3a7e7f174731f5086ebd9c21f9773e642b260160fe0a6ebe12d2','linux':'c61d44206f8bd533d30310840b5baaa7fd0e8421cd711b8d1f719a7a336cbce7'}[platform]
 archive=base/'build'/name
 if not archive.exists():urllib.request.urlretrieve(url+name,archive)
 if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected:raise RuntimeError('SHA-256 mismatch')
 with zipfile.ZipFile(archive) as z:
  z.extractall(out)
  for info in z.infolist():
   mode=info.external_attr>>16
   if mode and sys.platform!='win32':(out/info.filename).chmod(mode)
 dest=out/'resources/app';dest.mkdir(parents=True,exist_ok=True)
 subprocess.run([sys.executable,str(base/'packaging/icons.py'),str(base/'AppIcon.icns'),str(dest/'AppIcon.png')],check=True)
 for p in (base/'electron').glob('*'):
  if p.suffix in ('.cjs', '.json'):shutil.copy2(p,dest/p.name)
 (out/'resources/default_app.asar').unlink(missing_ok=True)
 for name in ('START-HERE.txt', 'START-HIER.txt', 'Beispiel-LED.piwire', 'Beispiel-Ampel.piwire', 'Beispiel-Lampe.piwire','Beispiel-Transistor.piwire','Beispiel-RC.piwire','Beispiel-Motor.piwire','Beispiel-Zaehler.piwire','Beispiel-I2C.piwire','Beispiel-ADC.piwire', 'Beispiel-Schaltplan.svg'):
  shutil.copy2(base/name,out/name)
 launcher='Diagnose-PiWire.cmd' if platform=='windows' else 'start-piwire.sh'
 shutil.copy2(base/'launchers'/launcher,out/launcher)
 shutil.copytree(base/'web',dest/'web',dirs_exist_ok=True)
 shutil.copytree(base/'updater',dest/'updater',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
 shutil.rmtree(dest/'simulation',ignore_errors=True)
 shutil.copytree(base/'simulation',dest/'simulation',ignore=shutil.ignore_patterns('__pycache__','tests'))
 subprocess.run([sys.executable,str(base/'mcp/stage.py'),str(dest/'mcp'),'win-x64' if platform=='windows' else 'linux-x64'],check=True)
 for name in ('Beispiel-LED.piwire','Beispiel-Ampel.piwire','Beispiel-Lampe.piwire','Beispiel-Transistor.piwire','Beispiel-RC.piwire','Beispiel-Motor.piwire','Beispiel-Zaehler.piwire','Beispiel-I2C.piwire','Beispiel-ADC.piwire'):
  shutil.copy2(base/name,dest/name)
 shutil.copy(base.parent/'docs/simulation.md',out/'Simulation-Guide.md')
 shutil.copy(base.parent/'docs/mcp.md',out/'MCP-Guide.md')
 old,new=('electron.exe','PiWire.exe') if platform=='windows' else ('electron','piwire')
 if (out/new).exists():(out/new).unlink()
 (out/old).rename(out/new)
 subprocess.run([sys.executable,str(base/'simulation/check_bundle.py'),str(out)],check=True)
 subprocess.run([sys.executable,str(base/'mcp/check_bundle.py'),str(out)],check=True)
else:raise SystemExit('Usage: python3 build.py mac|mac-dev|windows|linux')
print('Built:',out)

