"""No-network model installer tests. Fixtures replace weights, never the file checks."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import stat
import tempfile
import threading
import unittest
from unittest.mock import patch
import zipfile

from free_bible_reader.android_voice_policy import candidates, SpeechError
from studio import audio, voice_models


class OfflineModels(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / 'profile').mkdir()
        self.voice = audio._voice('ro_RO-mihai-medium')
        self.name = self.voice['id']
        self.files = {self.name + '.onnx': b'fixture-model-v1',
                      self.name + '.onnx.json': json.dumps({
                          'audio': {'sample_rate': 22050}, 'phoneme_type': 'espeak',
                          'num_speakers': 1, 'phoneme_id_map': {'a': [1]},
                          'espeak': {'voice': 'ro'}}).encode()}
        self.voice['files'] = [{'name': k, 'bytes': len(v), 'sha256': hashlib.sha256(v).hexdigest()}
                               for k, v in self.files.items()]
        for k, v in self.files.items():
            (self.root / k).write_bytes(v)
        self.pair = [(k, self.root / k) for k in self.files]
        self.enterContext(patch.object(audio, 'data_root', return_value=self.root/'profile'))
        self.enterContext(patch.object(voice_models, 'manifest', return_value={'voices': [self.voice]}))
        self.probe = self.enterContext(patch.object(audio, '_probe', return_value='test-engine'))
        self.target = audio._voice_path(self.name)

    def archive(self, files=None):
        path = self.root / 'offline.zip'
        with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as z:
            for name, data in (files or self.files).items():
                z.writestr(name, data)
        return [(path.name, path)]

    def test_pair_in_reverse_order_and_zip_in_one_directory(self):
        for inputs in [self.pair[::-1], self.archive({'ro/'+k: v for k, v in self.files.items()})]:
            with self.subTest(files=[name for name, _ in inputs]):
                result = audio.import_voice(inputs)
                self.assertEqual(result['voice_id'], self.name)
                self.assertTrue(audio._verify_voice(self.voice, True))
                self.assertFalse(self.target.with_suffix('.previous').exists())
                marker = json.loads((self.target/'installation.json').read_bytes())
                self.assertEqual(marker['license'], self.voice['license'])
                self.assertEqual(marker['runtime_tested'], 'test-engine')
        self.assertEqual(self.probe.call_count, 2)

    def test_missing_config_partial_and_mismatched_names(self):
        for inputs in [self.pair[:1], self.pair[1:], self.pair[:1]+[('other.onnx.json',self.pair[1][1])],
                       self.archive({self.pair[0][0]: self.files[self.pair[0][0]]})]:
            with self.assertRaisesRegex(ValueError, 'VOICE_PAIR_REQUIRED'):
                audio.import_voice(inputs)
        with self.assertRaisesRegex(ValueError, 'VOICE_PAIR_REQUIRED'):
            audio.import_voice(self.pair, expected='ro_RO-raluca-high')
        self.probe.assert_not_called()
        self.assertFalse(self.target.exists())

    def test_unsafe_duplicate_or_unrelated_archive_members(self):
        link = zipfile.ZipInfo('link/README.md')
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for bad in ['../LICENSE', '/LICENSE', 'C:/LICENSE', 'tool.exe',
                    'duplicate/'+self.pair[0][0], link]:
            with self.subTest(member=bad), self.assertRaisesRegex(ValueError, 'VOICE_ARCHIVE_UNSAFE'):
                audio.import_voice(self.archive({**self.files,bad:b'invalid'}))
        # zipfile normalizes separators on Windows when writing. Check the original entry name.
        inputs=self.archive({**self.files,'x/LICENSE':b'invalid'})
        raw=inputs[0][1]
        raw.write_bytes(raw.read_bytes().replace(b'x/LICENSE',b'x\\LICENSE'))
        with self.assertRaisesRegex(ValueError, 'VOICE_ARCHIVE_UNSAFE'):
            audio.import_voice(inputs)
        with self.assertRaisesRegex(ValueError, 'VOICE_PAIR_REQUIRED'):
            audio.import_voice(self.archive({str(i)+'/'+k:v for i,(k,v) in enumerate(self.files.items())}))
        self.assertFalse((self.root/'LICENSE').exists())
        self.probe.assert_not_called()

    def test_corrupt_download_replacement_and_failed_probe_preserve_previous_voice(self):
        audio.import_voice(self.pair)
        marker = self.target/'installation.json'
        before = marker.read_bytes()
        for corrupt in [b'', b'fixture-model-v2', b'fixture-model-v1!']:
            with self.assertRaisesRegex(ValueError, 'VOICE_IMPORT_INTEGRITY'):
                audio.import_voice(self.archive({**self.files,self.pair[0][0]:corrupt}))
        self.probe.side_effect = audio.AudioError('RUNTIME_PROBE_FAILED')
        with self.assertRaisesRegex(audio.AudioError,'RUNTIME_PROBE_FAILED'):
            audio.import_voice(self.pair)
        self.assertEqual(marker.read_bytes(), before)
        self.assertTrue(audio._verify_voice(self.voice, True))
        (self.target/self.pair[1][0]).unlink()
        self.assertFalse(audio._verify_voice(self.voice, True))

    def test_legacy_recovery_requires_exclusive_lock(self):
        audio.import_voice(self.pair)
        backup=self.target.with_name(self.name+'.previous')
        self.target.rename(backup)
        self.assertFalse(audio._voice_path(self.name).exists())
        self.assertTrue(backup.exists())
        with audio._change_voice(self.name):
            self.assertTrue(audio._verify_voice(self.voice, True))
        self.assertFalse(backup.exists())

    def test_cancellation_and_low_storage_leave_no_installation(self):
        event=threading.Event()
        event.set()
        with self.assertRaisesRegex(ValueError, 'CANCELLED'):
            audio.import_voice(self.pair, cancellation=event)
        with patch.object(voice_models.shutil, 'disk_usage') as disk:
            disk.return_value.free=0
            with self.assertRaisesRegex(ValueError,'VOICE_STORAGE_LOW'):
                audio.import_voice(self.pair)
        self.assertFalse(self.target.exists())
        self.probe.assert_not_called()

    def test_configuration_rejects_bad_sample_rate_locale_speakers_and_phonemes(self):
        file=self.pair[1][1]
        cfg=json.loads(file.read_bytes())
        voice_models.check_config(self.root,self.voice)
        for override in [{'audio':{'sample_rate':44100}}, {'espeak':{'voice':'de'}},
                         {'num_speakers':2}, {'phoneme_type':'text'}, {'phoneme_id_map':{}}]:
            file.write_text(json.dumps({**cfg,**override}))
            with self.assertRaisesRegex(ValueError,'VOICE_CONFIG_MISMATCH'):
                voice_models.check_config(self.root,self.voice)

    def test_expected_language_is_checked_before_windows_synthesis(self):
        with patch.object(audio,'_native_catalog',return_value={'voices':[
                {'provider':'windows-media','id':'de','language':'de-DE'}]}), \
             patch.object(audio,'_native_command',return_value=['fixture']), patch.object(audio,'_run_owned') as run:
            with self.assertRaisesRegex(ValueError,'VOICE_LANGUAGE_MISMATCH'):
                audio.synthesize({'provider':'windows-media','voice':'de','text':'Înțelepciunea','expected_language':'ro_RO'})
            run.assert_not_called()

    def test_network_and_unknown_android_voices_cannot_read_offline_only_content(self):
        for network in [True,None]:
            voice={'id':'system','provider':'android-native','language':'ron','installed':True,'network_required':network}
            payload={'voice':'system','provider':'android-native','expected_language':'ro_RO','offline_only':True}
            with self.assertRaises(SpeechError):
                candidates(payload,{'voices':[voice]})
            offline={**voice,'id':'piper-ro','provider':'piper','network_required':False}
            options, code=candidates({**payload,'speech_mode':'auto'},{'voices':[voice,offline]})
            self.assertEqual([o['id'] for o in options],['piper-ro'])
            self.assertEqual(code,'ro')

    def test_only_romanian_utterances_get_cedilla_conversion(self):
        original='ă â î ș ț Ă Â Î Ș Ț ş ţ Ş Ţ'
        self.assertEqual(voice_models.speech_text(original,'ro_RO'),'ă â î ș ț Ă Â Î Ș Ț ș ț Ș Ț')
        self.assertEqual(voice_models.speech_text(original,'tr-TR'),original)
