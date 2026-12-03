"""Private staged updates. Native bridges supply trusted package/installation paths."""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import time
import uuid


def version(text):
    if not isinstance(text,str) or not re.fullmatch(r'v?\d+\.\d+\.\d+',text):raise ValueError('Invalid update version')
    return tuple(map(int,text.lstrip('v').split('.')))


def header(path,size):
    with Path(path).open('rb') as f:return f.read(size)

def digest(path):
    with Path(path).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()


def write(path,value):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    temporary=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp')
    with temporary.open('x',encoding='utf-8') as f:
        if os.name!='nt':os.chmod(temporary,0o600)
        json.dump(value,f);f.flush();os.fsync(f.fileno())
    os.replace(temporary,path)


def read(root):
    try:return json.loads((Path(root)/'pending.json').read_text(encoding='utf-8'))
    except FileNotFoundError:return {'phase':'idle'}


def alive(pid):
    if type(pid)!=int or pid<=0:return False
    if os.name=='nt':
        import ctypes
        from ctypes import wintypes
        ctypes.windll.kernel32.OpenProcess.restype=wintypes.HANDLE
        ctypes.windll.kernel32.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD]
        ctypes.windll.kernel32.GetExitCodeProcess.argtypes=[wintypes.HANDLE,ctypes.POINTER(wintypes.DWORD)]
        ctypes.windll.kernel32.CloseHandle.argtypes=[wintypes.HANDLE]
        handle=ctypes.windll.kernel32.OpenProcess(0x1000,False,pid)
        if not handle:return False
        code=ctypes.c_ulong();ok=ctypes.windll.kernel32.GetExitCodeProcess(handle,ctypes.byref(code));ctypes.windll.kernel32.CloseHandle(handle)
        return bool(ok and code.value==259)
    try:os.kill(pid,0);return True
    except ProcessLookupError:return False
    except PermissionError:return True


@contextlib.contextmanager
def lock(root,name='state.lock',wait=10):
    path=Path(root)/name;deadline=time.monotonic()+wait
    while True:
        try:
            fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.write(fd,str(os.getpid()).encode());os.close(fd);break
        except FileExistsError:
            try:
                content=path.read_text();pid=int(content) if content else None
                if pid is not None and not alive(pid):path.unlink();continue
            except FileNotFoundError:continue
            except ValueError:pass
            if time.monotonic()>deadline:raise RuntimeError('Another updater is busy')
            time.sleep(.05)
    try:yield
    finally:path.unlink(missing_ok=True)


def run(args,timeout=1200,cwd=None):
    result=subprocess.run(args,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout,
                          creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0,cwd=cwd)
    if result.returncode:raise RuntimeError('Update operation failed: '+(result.stderr+result.stdout)[-2000:])
    return result.stdout.strip()


def bundle(path):
    info=plistlib.loads((Path(path)/'Contents/Info.plist').read_bytes())
    if info.get('CFBundleIdentifier')!='de.piwire.desktop2':raise ValueError('The update is not a PiWire app')
    return info


def target_valid(kind,target,current):
    p=Path(target)
    if not p.is_absolute() or p.is_symlink() or not p.exists():raise ValueError('Invalid installation location')
    if kind=='mac':
        if p.suffix!='.app' or bundle(p)['CFBundleShortVersionString']!=current:raise ValueError('Installed app version changed')
        if not os.access(p.parent,os.W_OK):raise ValueError('Move PiWire to a writable Applications folder before updating')
    elif kind=='windows':
        data=json.loads((p/'resources/app/package.json').read_text())
        if data.get('name')!='piwire' or data.get('version')!=current or not (p/'PiWire.exe').is_file():raise ValueError('Invalid Windows installation')
        if not os.access(p,os.W_OK):raise ValueError('The PiWire installation is not writable')
    elif kind=='appimage':
        if header(p,4)!=b'\x7fELF' or not os.access(p.parent,os.W_OK):raise ValueError('The current AppImage cannot be replaced')
    elif kind=='deb':
        if str(p)!='/opt/piwire' or not (hasattr(os,'geteuid') and os.geteuid()==0 or shutil.which('pkexec')):raise ValueError('DEB updates require /opt/piwire and a desktop authorization agent (pkexec)')
        if run(['/usr/bin/dpkg-query','-W','-f=${Version}','piwire'],30)!=current:raise ValueError('Installed package version changed')
    else:raise ValueError('This package format cannot be updated in place')


def copy_runtime(stage):
    python_root=Path(sys.executable).resolve().parent
    if os.name!='nt':python_root=python_root.parent
    runner=stage/'runner';shutil.copytree(python_root,runner,symlinks=True)
    return runner/('python.exe' if os.name=='nt' else 'bin/python3')


def windows_version(path):
    import ctypes
    from ctypes import wintypes as W
    library=ctypes.WinDLL('version',use_last_error=True)
    library.GetFileVersionInfoSizeW.argtypes=[W.LPCWSTR,ctypes.POINTER(W.DWORD)];library.GetFileVersionInfoSizeW.restype=W.DWORD
    library.GetFileVersionInfoW.argtypes=[W.LPCWSTR,W.DWORD,W.DWORD,W.LPVOID];library.GetFileVersionInfoW.restype=W.BOOL
    library.VerQueryValueW.argtypes=[W.LPCVOID,W.LPCWSTR,ctypes.POINTER(ctypes.c_void_p),ctypes.POINTER(W.UINT)];library.VerQueryValueW.restype=W.BOOL
    size=library.GetFileVersionInfoSizeW(str(path),None)
    if not size:raise ValueError('Windows installer has no version resource')
    data=ctypes.create_string_buffer(size)
    if not library.GetFileVersionInfoW(str(path),0,size,data):raise ValueError('Invalid installer version resource')
    pointer=ctypes.c_void_p();length=W.UINT()
    if not library.VerQueryValueW(data,'\\',ctypes.byref(pointer),ctypes.byref(length)) or length.value<52:raise ValueError('Invalid installer version data')
    words=ctypes.cast(pointer,ctypes.POINTER(W.DWORD))
    if words[0]!=0xFEEF04BD:raise ValueError('Invalid installer version signature')
    return words[2]>>16,words[2]&65535,words[3]>>16


def prepare(request):
    root=Path(request['root']);root.mkdir(parents=True,exist_ok=True,mode=0o700)
    if os.name!='nt':root.chmod(0o700)
    kind=request['kind'];target=Path(request['target']);package=Path(request['package']);current=request['current'];new=request['version']
    if version(new)<=version(current):raise ValueError('The update must be newer than the running app')
    expected=request['sha256']
    if not re.fullmatch('[0-9a-f]{64}',expected) or digest(package)!=expected:raise ValueError('Update checksum mismatch')
    target_valid(kind,target,current)
    stage=root/('stage-'+uuid.uuid4().hex);stage.mkdir(mode=0o700)
    try:
        staged=stage/package.name;shutil.copy2(package,staged)
        if digest(staged)!=expected:raise ValueError('Staged package checksum mismatch')
        candidate=None
        if kind=='mac':
            mount=stage/'mount';mount.mkdir()
            try:
                run(['/usr/bin/hdiutil','attach','-readonly','-nobrowse','-mountpoint',str(mount),str(staged)],120)
                source=mount/'PiWire.app'
                if bundle(source)['CFBundleShortVersionString']!=new:raise ValueError('App version does not match the release')
                run(['/usr/bin/codesign','--verify','--deep','--strict',str(source)],120)
                candidate=stage/'PiWire.app';run(['/usr/bin/ditto',str(source),str(candidate)],300)
                run(['/usr/bin/codesign','--verify','--deep','--strict',str(candidate)],120)
            finally:
                subprocess.run(['/usr/bin/hdiutil','detach',str(mount)],capture_output=True,timeout=30)
        elif kind=='windows':
            if header(staged,2)!=b'MZ':raise ValueError('Invalid Windows installer')
            if windows_version(staged)!=version(new):raise ValueError('Installer version does not match the release')
        elif kind=='appimage':
            with staged.open('rb') as f:magic=f.read(20)
            if magic[:4]!=b'\x7fELF' or magic[8:11]!=b'AI\x02' or magic[18:20]!=b'>\x00':raise ValueError('Invalid x64 AppImage')
            staged.chmod(0o755)
            run([str(staged),'--appimage-extract','usr/lib/piwire/resources/app/package.json'],60,cwd=stage)
            metadata=json.loads((stage/'squashfs-root/usr/lib/piwire/resources/app/package.json').read_text())
            if metadata.get('name')!='piwire' or metadata.get('version')!=new:raise ValueError('AppImage version does not match the release')
            shutil.rmtree(stage/'squashfs-root')
        elif kind=='deb':
            if run(['/usr/bin/dpkg-deb','-f',str(staged),'Package'],30)!='piwire' or run(['/usr/bin/dpkg-deb','-f',str(staged),'Version'],30)!=new or run(['/usr/bin/dpkg-deb','-f',str(staged),'Architecture'],30)!='amd64':raise ValueError('Invalid PiWire DEB identity/version')
        # An independent runtime survives replacement of the currently running installation.
        runner=copy_runtime(stage)
        helper=stage/'manager.py';shutil.copy2(__file__,helper)
        state={'phase':'ready','kind':kind,'target':str(target),'package':str(staged),'sha256':expected,
               'current':current,'version':new,'candidate':str(candidate) if candidate else None,
               'runner':str(runner),'helper':str(helper),
               'wait_pids':[],'restart':False,'created':time.time()}
        with lock(root):
            old=read(root)
            if old.get('phase') in ('ready','applying'):raise ValueError('An update is already prepared')
            write(root/'pending.json',state)
        return public(state)
    except Exception:
        shutil.rmtree(stage,ignore_errors=True);raise


def public(state):return {k:state[k] for k in ('phase','version','error') if k in state}


def arm(request):
    root=Path(request['root'])
    with lock(root):
        state=read(root)
        if state.get('phase') not in ('ready','applying'):return public(state)
        if state['target']!=request['target']:raise ValueError('The pending update belongs to another installation')
        state['wait_pids']=list(set(state.get('wait_pids',[])+[request['pid']]))
        state['restart']=state.get('restart',False) or request.get('restart',False)
        write(root/'pending.json',state)
    args=[state['runner'],state['helper'],'--apply',str(root)]
    env={k:v for k,v in os.environ.items() if not k.startswith(('PYTHON','DYLD_','LD_'))};env['PYTHONDONTWRITEBYTECODE']='1'
    flags=subprocess.DETACHED_PROCESS|subprocess.CREATE_NEW_PROCESS_GROUP if os.name=='nt' else 0
    subprocess.Popen(args,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                     env=env,start_new_session=os.name!='nt',creationflags=flags,close_fds=True)
    return public(state)


def install(state,root):
    target=Path(state['target']);package=Path(state['package']);kind=state['kind']
    if digest(package)!=state['sha256']:raise ValueError('Prepared update was modified; download it again')
    target_valid(kind,target,state['current'])
    backup=None;backup_ready=False;adjacent=None
    try:
        if kind=='mac' or kind=='appimage':
            candidate=Path(state['candidate']) if kind=='mac' else package
            adjacent=target.with_name('.'+target.name+'.update-'+uuid.uuid4().hex)
            if kind=='mac':
                if bundle(candidate)['CFBundleShortVersionString']!=state['version']:raise ValueError('Prepared app version changed')
                run(['/usr/bin/codesign','--verify','--deep','--strict',str(candidate)],120)
                run(['/usr/bin/ditto',str(candidate),str(adjacent)],300)
            else:shutil.copy2(candidate,adjacent);adjacent.chmod(0o755)
            backup=target.with_name('.'+target.name+'.previous-'+uuid.uuid4().hex)
            os.replace(target,backup)
            try:os.replace(adjacent,target)
            except Exception:os.replace(backup,target);backup=None;raise
            state['backup']=str(backup)
        elif kind=='windows':
            backup=target.with_name('.'+target.name+'.previous-'+uuid.uuid4().hex);shutil.copytree(target,backup,symlinks=True);backup_ready=True
            # NSIS /D must be the final, unquoted argument, even when it contains spaces.
            command=subprocess.list2cmdline([str(package),'/S'])+' /D='+str(target)
            run(command,1200)
            installed=json.loads((target/'resources/app/package.json').read_text())
            if installed['version']!=state['version']:raise RuntimeError('Installer did not install the requested version')
            state['backup']=str(backup)
        else:
            run(([] if hasattr(os,'geteuid') and os.geteuid()==0 else ['/usr/bin/pkexec'])+['/usr/bin/dpkg','--install',str(package)],1200)
            if run(['/usr/bin/dpkg-query','-W','-f=${Version}','piwire'],30)!=state['version']:raise RuntimeError('DEB version verification failed')
        return state
    except Exception:
        if adjacent and adjacent.exists():
            if adjacent.is_dir():shutil.rmtree(adjacent,ignore_errors=True)
            else:adjacent.unlink(missing_ok=True)
        if kind=='windows' and backup and backup.is_dir() and not backup_ready:shutil.rmtree(backup,ignore_errors=True)
        if kind=='windows' and backup and backup.is_dir() and backup_ready:
            failed=target.with_name('.'+target.name+'.failed-'+uuid.uuid4().hex)
            os.replace(target,failed);os.replace(backup,target);shutil.rmtree(failed,ignore_errors=True)
        raise


def confirm(request):
    root=Path(request['root'])
    with lock(root):
        state=read(root)
        if state.get('phase') not in ('installed','ready','complete') or state.get('version')!=request['current'] or state.get('target')!=request['target']:return public(state)
        state['phase']='complete';write(root/'pending.json',state)
    backup=Path(state.get('backup','/nonexistent'))
    target=Path(state['target'])
    allowed=backup.parent==target.parent and backup.name.startswith('.'+target.name+'.previous-')
    inside=root.resolve() in backup.resolve().parents
    if (allowed or inside) and backup.exists() and not backup.is_symlink():
        if backup.is_dir():shutil.rmtree(backup,ignore_errors=True)
        else:backup.unlink(missing_ok=True)
    directory=Path(state['package']).parent
    if directory.parent==root and directory.name.startswith('stage-') and directory.is_dir() and not directory.is_symlink():
        shutil.rmtree(directory,ignore_errors=True)
    (root/'downloads'/Path(state['package']).name).unlink(missing_ok=True)
    return public(state)


def launch(state):
    target=state['target'];kind=state['kind']
    if kind=='mac':args=['/usr/bin/open','-n',target]
    elif kind=='windows':args=[str(Path(target)/'PiWire.exe')]
    elif kind=='appimage':args=[target]
    else:args=['/usr/bin/piwire']
    env={k:v for k,v in os.environ.items() if not k.startswith(('PYTHON','DYLD_','LD_','APPIMAGE','APPDIR'))}
    subprocess.Popen(args,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=os.name!='nt',creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)


def apply(root):
    root=Path(root)
    try:
        with lock(root,'apply.lock',.2):
            while True:
                with lock(root):state=read(root)
                if state.get('phase') not in ('ready','applying'):return
                if any(alive(pid) for pid in state.get('wait_pids',[])):time.sleep(.2);continue
                time.sleep(.5)
                with lock(root):
                    state=read(root)
                    if any(alive(pid) for pid in state.get('wait_pids',[])):continue
                    state['phase']='applying';write(root/'pending.json',state)
                break
            try:
                state=install(state,root);state['phase']='installed'
            except Exception as error:state['phase']='failed';state['error']=str(error)
            with lock(root):
                latest=read(root);state['restart']=state.get('restart') or latest.get('restart',False);write(root/'pending.json',state)
            if state['restart']:launch(state)
    except RuntimeError as error:
        if str(error)!='Another updater is busy':raise


def main():
    if len(sys.argv)==3 and sys.argv[1]=='--apply':apply(sys.argv[2]);return
    request=json.load(sys.stdin)
    try:
        action=request.pop('action')
        if action=='prepare':result=prepare(request)
        elif action=='arm':result=arm(request)
        elif action=='status':result=public(read(request['root']))
        elif action=='confirm':result=confirm(request)
        else:raise ValueError('Unknown update operation')
        print(json.dumps({'result':result}))
    except Exception as error:print(json.dumps({'error':str(error)}))

if __name__=='__main__':main()
