"""Verify staged update integrity and failure recovery without touching installed apps."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('update_manager',Path(__file__).resolve().parents[2]/'updater/manager.py')
U=importlib.util.module_from_spec(spec);spec.loader.exec_module(U)

class Updates(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.base=Path(self.temp.name);self.root=self.base/'private';self.old=self.base/'Pi Wire.AppImage'
        self.header=bytearray(20);self.header[:4]=b'\x7fELF';self.header[8:11]=b'AI\x02';self.header[18:20]=b'>\0'
        self.old.write_bytes(bytes(self.header)+b'old');self.package=self.base/'new.AppImage';self.package.write_bytes(bytes(self.header)+b'new')
        self.request={'root':str(self.root),'kind':'appimage','target':str(self.old),'package':str(self.package),'current':'2.4.0','version':'2.5.0','sha256':U.digest(self.package)}
    def tearDown(self):self.temp.cleanup()
    def prepare(self):
        def extract(args,timeout=0,cwd=None):
            target=Path(cwd)/'squashfs-root/usr/lib/piwire/resources/app/package.json';target.parent.mkdir(parents=True);target.write_text(json.dumps({'name':'piwire','version':'2.5.0'}));return ''
        with patch.object(U,'copy_runtime',return_value=self.base/'test-python'),patch.object(U,'run',side_effect=extract):return U.prepare(self.request)
    def test_prepare_keeps_running_app_and_versioned_private_state(self):
        self.assertEqual(self.prepare()['phase'],'ready');self.assertTrue(self.old.read_bytes().endswith(b'old'))
        state=U.read(self.root);self.assertEqual(U.digest(state['package']),state['sha256'])
        with self.assertRaisesRegex(ValueError,'already prepared'):self.prepare()
    def test_hash_and_downgrade_rejected_before_staging(self):
        with self.assertRaisesRegex(ValueError,'checksum'):U.prepare({**self.request,'sha256':'0'*64})
        with self.assertRaisesRegex(ValueError,'newer'):U.prepare({**self.request,'version':'2.3.0'})
        self.assertTrue(self.old.read_bytes().endswith(b'old'))
    def test_modified_staged_package_never_replaces_running_app(self):
        self.prepare();state=U.read(self.root);Path(state['package']).write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError,'modified'):U.install(state,self.root)
        self.assertTrue(self.old.read_bytes().endswith(b'old'))
    def test_atomic_swap_and_cleanup_after_confirmed_new_start(self):
        self.prepare();state=U.install(U.read(self.root),self.root)
        self.assertTrue(self.old.read_bytes().endswith(b'new'));self.assertTrue(Path(state['backup']).read_bytes().endswith(b'old'))
        state['phase']='installed';U.write(self.root/'pending.json',state)
        next_stage=self.root/'stage-next-preparation';next_stage.mkdir();(next_stage/'in-progress').write_text('keep')
        U.confirm({'root':str(self.root),'target':str(self.old),'current':'2.5.0'})
        self.assertTrue((next_stage/'in-progress').exists(),'confirmation must not remove another preparation')
        self.assertEqual(U.read(self.root)['phase'],'complete');self.assertFalse(Path(state['backup']).exists())
    def test_swap_failure_restores_previous_app(self):
        self.prepare();real=U.os.replace
        def fail_new(source,target):
            if '.update-' in Path(source).name and Path(target)==self.old:raise OSError('simulated replacement failure')
            return real(source,target)
        with patch.object(U.os,'replace',side_effect=fail_new),self.assertRaises(OSError):U.install(U.read(self.root),self.root)
        self.assertTrue(self.old.read_bytes().endswith(b'old'))
        self.assertFalse(list(self.base.glob('.*.update-*')))
    def test_wrong_installation_cannot_arm_update(self):
        self.prepare()
        with self.assertRaisesRegex(ValueError,'another installation'):U.arm({'root':str(self.root),'target':'/somewhere/else','pid':1,'restart':False})
    def test_arm_persists_restart_intent_and_waiting_process(self):
        self.prepare()
        with patch.object(U.subprocess,'Popen') as child:
            request={'root':str(self.root),'target':str(self.old),'pid':12345,'restart':False}
            U.arm(request);U.arm({**request,'restart':True})
            state=U.read(self.root);self.assertEqual(state['wait_pids'],[12345]);self.assertTrue(state['restart'])
            self.assertEqual(child.call_args.kwargs['stdin'],U.subprocess.DEVNULL)
    def test_apply_waits_for_exit_and_later_does_not_relaunch(self):
        self.prepare();state=U.read(self.root);state['wait_pids']=[12345];U.write(self.root/'pending.json',state)
        with patch.object(U,'alive',side_effect=[True,False,False]),patch.object(U.time,'sleep'),patch.object(U,'install',side_effect=lambda s,r:s) as install,patch.object(U,'launch') as launch:
            U.apply(self.root);install.assert_called_once();launch.assert_not_called()
        self.assertEqual(U.read(self.root)['phase'],'installed')

    def windows_state(self):
        target=self.base/'Installed App';(target/'resources/app').mkdir(parents=True)
        (target/'resources/app/package.json').write_text('{"name":"piwire","version":"2.4.0"}')
        (target/'PiWire.exe').write_bytes(b'old executable');(target/'user-note').write_text('keep')
        return {'kind':'windows','target':str(target),'package':str(self.package),'sha256':U.digest(self.package),'current':'2.4.0','version':'2.5.0'}
    def test_incomplete_windows_backup_never_replaces_working_app(self):
        state=self.windows_state();target=Path(state['target'])
        def full_disk(source,destination,**kwargs):
            Path(destination).mkdir();Path(destination,'partial').write_text('incomplete');raise OSError('disk full')
        with patch.object(U.shutil,'copytree',side_effect=full_disk),self.assertRaises(OSError):U.install(state,self.root)
        self.assertEqual((target/'PiWire.exe').read_bytes(),b'old executable');self.assertEqual((target/'user-note').read_text(),'keep')
        self.assertFalse(list(self.base.glob('.Installed App.previous-*')))
    def test_failed_windows_installer_restores_full_previous_directory(self):
        state=self.windows_state();target=Path(state['target'])
        def failed_installer(*args,**kwargs):
            (target/'resources/app/package.json').write_text('{"name":"piwire","version":"2.5.0"}');(target/'incomplete-new-file').write_text('broken');raise RuntimeError('installer failed')
        with patch.object(U,'run',side_effect=failed_installer),self.assertRaises(RuntimeError):U.install(state,self.root)
        self.assertEqual(json.loads((target/'resources/app/package.json').read_text())['version'],'2.4.0')
        self.assertFalse((target/'incomplete-new-file').exists());self.assertEqual((target/'user-note').read_text(),'keep')
