"""Offline tests. All test clips are synthetic and written into a temporary project."""
import base64
import contextlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
import wave

import ash_recording as tool


def json_reply(x):
    return json.dumps(x).encode(), None


def wav_fixture():
    f = io.BytesIO()
    with wave.open(f,'wb') as w:
        w.setparams((1,2,16000,0,'NONE','NONE'))
        w.writeframes(bytes(8000))
    return f.getvalue()


class ServiceDouble:
    def __init__(self, mp3=None):
        self.audio = mp3
        self.posts, self.gets = [], []
        self.pages = [{'history':[], 'has_more':False}]
        self.models = [{'model_id':'eleven_v3','can_do_text_to_speech':True}]
        self.fail_once = False

    def __call__(self, method, path, body=None):
        if method=='GET':
            self.gets.append(path)
            if path=='/v1/models':
                return json_reply(self.models)
            if path.startswith('/v1/history?'):
                page = int(parse_qs(urlsplit(path).query).get('start_after_history_item_id',['page0'])[0][-1])
                return json_reply(self.pages[page])
            if path.endswith('/audio'):
                return wav_fixture(), None
        if method=='POST':
            self.posts.append((path,body))
            if self.fail_once:
                self.fail_once=False
                raise TimeoutError('test response lost after send')
            return (json.dumps({'audio_base64':base64.b64encode(self.audio).decode(),
                    'alignment':{'characters':['a'],'character_start_times_seconds':[0],
                                 'character_end_times_seconds':[.1]},
                    'normalized_alignment':None}).encode(), 'offline-request-test')
        raise AssertionError(f'unexpected call {method} {path}')


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root=Path(self.temp.name)
        self.game,self.work=root/'game',root/'work'
        for rel in ['tools/index-ash-takes.py','richmond/src/ash/bank.mjs']:
            p=self.game/rel;p.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(tool.GAME/rel,p)
        self.batch=tool.Batch(self.game,self.work)
        self.cues=tool.load_bank(self.game)
        self.a,self.b=self.cues[:2]
        self.ids=self.a['id']+','+self.b['id']
        self.prompts=self.game/'tools/ash-recording/selected-prompts.json'
        override=patch.object(tool,'SELECTED_PROMPTS',self.prompts)
        override.start()
        self.addCleanup(override.stop)

    def tearDown(self):
        self.temp.cleanup()

    def act(self,*args,api=None):
        opts=tool.parser().parse_args([*args,'--game',str(self.game),'--work',str(self.work)])
        with contextlib.redirect_stdout(io.StringIO()):
            return tool.run(opts,api)

    def history_item(self,c,id_,text=None,voice=tool.VOICE):
        return dict(history_item_id=id_,source='TTS',voice_id=voice,model_id='eleven_v3',
                    text=text if text is not None else c['text'])

    def test_plan_matches_every_master_cue_and_is_offline(self):
        self.assertEqual(len(self.cues),166)
        self.assertEqual(sum(len(c['text']) for c in self.cues),13158)
        with patch.object(tool,'Service',side_effect=AssertionError('offline command opened network')):
            report=self.work.parent/'plan.json'
            self.act('plan','--report',str(report))
            self.assertEqual(len(tool.read_json(report)['cues']),166)
        p=tool.parser().parse_args(['plan','--audition'])
        self.assertEqual([c['audition_order'] for c in tool.selection(self.cues,p)],list(range(1,13)))
        self.assertIn('GRN-011',[c['id'] for c in self.cues])

    def test_script_drift_stops_before_any_request(self):
        p=self.game/'richmond/src/ash/bank.mjs'
        p.write_text(p.read_text().replace('Boof,','Boofio,',1))
        with self.assertRaises(tool.Problem):
            self.act('record',api=ServiceDouble())

    def test_import_install_duration_and_repeat_are_identical(self):
        incoming=self.work.parent/'incoming'
        incoming.mkdir();src=incoming/'export-renamed.wav';src.write_bytes(wav_fixture())
        mapfile=incoming/'mapping.json';mapfile.write_text(json.dumps({self.a['id']:src.name}))
        self.act('import','--files',str(incoming),'--map',str(mapfile))
        self.act('install')
        idx=self.game/'richmond/src/ash/recordings.mjs'
        original=idx.read_bytes();self.assertIn(b'"TEE-001": 250',original)
        self.assertIn(b'assets/ash/ash_tee_001.wav',original)
        self.act('import','--files',str(incoming),'--map',str(mapfile))
        self.act('install')
        self.assertEqual(idx.read_bytes(),original)
        api=ServiceDouble()
        self.act('record','--ids',self.a['id'],api=api)
        self.assertEqual((api.gets,api.posts),([],[]))
        with self.assertRaises(tool.Problem):
            self.batch.save(self.a,wav_fixture()+b'different',{'source':'test'})

    def test_history_paginates_and_accepts_only_danny_and_exact_text(self):
        api=ServiceDouble()
        api.pages=[dict(history=[self.history_item(self.a,'wrong',voice='other'),
                                 self.history_item(self.a,'wrong-text',text=self.a['text']+' extra'),
                                 self.history_item(self.a,'latest',text=tool.DIRECTION+self.a['text'])],
                        has_more=True,last_history_item_id='page1'),
                   dict(history=[self.history_item(self.a,'old'),self.history_item(self.b,'other-cue')],has_more=False)]
        self.act('recover','--ids',self.ids,api=api)
        self.assertEqual(api.posts,[])
        self.assertTrue(any('start_after_history_item_id=page1' in p for p in api.gets))
        self.assertEqual(tool.read_json(self.batch.note('receipts',self.a))['history_item_id'],'latest')
        self.assertEqual(tool.read_json(self.batch.note('receipts',self.b))['text'],self.b['text'])
        self.act('record','--ids',self.ids,api=api)
        self.assertEqual(api.posts,[])

    def test_history_matches_all_production_directions_but_requires_exact_spoken_copy(self):
        line=self.a['text']
        for prefix in ['', '[slowly] [dryly] ', '[slowly] [under his breath] ', '[slowly] [reluctantly impressed] ']:
            with self.subTest(prefix=prefix):
                api=ServiceDouble()
                invalid=[prefix+'Listen. '+line, prefix+line+' One more thing.', prefix+line.replace('golf','tennis'),
                         '[slowly] [shouting] '+line, '[slowly] [dryly] [whispering] '+line]
                api.pages=[dict(history=[self.history_item(self.a,'extra-'+str(i),text) for i,text in enumerate(invalid)]
                                + [self.history_item(self.a,'approved',prefix+line)],has_more=False)]
                matches=tool.history_for(api,tool.VOICE,[self.a])
                self.assertEqual(matches[self.a['id']]['history_item_id'],'approved')
                self.assertEqual(matches[self.a['id']]['text'],prefix+line)
                self.assertEqual(api.posts,[])

    def test_exact_selected_pickup_is_preferred_even_on_a_later_page(self):
        pickup='[slowly] Boof, you handle the golf ... [dryly] I brought the grass.'
        tool.dump(self.prompts,{self.a['id']:pickup})
        rejected=ServiceDouble()
        rejected.pages=[dict(history=[self.history_item(self.a,'wrong-punctuation',pickup.replace(' ... ','. ')),
                                      self.history_item(self.a,'wrong-direction',pickup.replace('[dryly]','[amused]'))],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=rejected)
        self.assertIsNone(self.batch.existing(self.a))
        api=ServiceDouble()
        api.pages=[dict(history=[self.history_item(self.a,'altered',pickup.replace(' ... ','. ')),
                                 self.history_item(self.a,'ordinary')],has_more=True,last_history_item_id='page1'),
                   dict(history=[self.history_item(self.a,'chosen',pickup)],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=api)
        rec=tool.read_json(self.batch.note('receipts',self.a))
        self.assertEqual((rec['history_item_id'],rec['submitted_text'],rec['text']),('chosen',pickup,self.a['text']))
        self.act('recover','--ids',self.b['id'],api=api)
        self.assertIsNone(self.batch.existing(self.b))
        self.assertEqual(api.posts,[])

    def test_selected_prompt_cannot_be_assigned_to_two_cues(self):
        for other in [tool.DIRECTION+self.b['text'],'a shared pickup']:
            mapping={self.a['id']:other}
            if other=='a shared pickup':
                mapping[self.b['id']]=other
            tool.dump(self.prompts,mapping)
            with self.assertRaisesRegex(tool.Problem,'another cue'):
                self.act('plan')
        tool.dump(self.prompts,{'FAK-999':'unexpected'})
        with self.assertRaisesRegex(tool.Problem,'approved cue IDs'):
            self.act('plan')

    @unittest.skipUnless(shutil.which('ffprobe'),'ffprobe required before a POST')
    def test_selected_submission_applies_only_to_direction_capable_models(self):
        pickup=self.b['text'].replace('three things.', 'three things… [under his breath]')
        tool.dump(self.prompts,{self.b['id']:pickup})
        for model in ['eleven_v3','eleven_v4','eleven_multilingual_v2']:
            api=ServiceDouble()
            api.models=[{'model_id':model,'can_do_text_to_speech':True}]
            api.fail_once=True
            with self.assertRaises(TimeoutError):
                self.act('record','--ids',self.b['id'],api=api)
            self.assertEqual(api.posts[0][1]['text'],self.b['text'] if model=='eleven_multilingual_v2' else pickup)
            self.batch.note('pending',self.b).unlink()

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'MP3 audio toolchain')
    def test_serial_resume_uses_actual_timestamp_endpoint_and_measured_container_duration(self):
        result=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-f','wav','-i','pipe:0',
                    '-codec:a','libmp3lame','-f','mp3','pipe:1'],input=wav_fixture(),capture_output=True,check=True)
        api=ServiceDouble(result.stdout)
        self.act('record','--ids',self.ids,'--limit','1',api=api)
        self.assertEqual(len(api.posts),1)
        path,body=api.posts[0]
        self.assertEqual(path,'/v1/text-to-speech/'+tool.VOICE+'/with-timestamps?output_format=mp3_44100_128')
        self.assertEqual(body,{'text':tool.DIRECTION+self.a['text'],'model_id':'eleven_v3'})
        self.act('record','--ids',self.ids,api=api)
        self.assertEqual(len(api.posts),2)
        self.assertEqual(api.posts[1][1]['text'],tool.DIRECTION+self.b['text'])
        rec=tool.read_json(self.batch.note('receipts',self.a))
        self.assertEqual(rec['request_id'],'offline-request-test')
        self.assertGreater(rec['duration_ms'],1000*rec['alignment']['character_end_times_seconds'][-1])
        self.act('install')
        idx=self.game/'richmond/src/ash/recordings.mjs'
        self.assertIn(f'"TEE-001": {rec["duration_ms"]}',idx.read_text())

    @unittest.skipUnless(shutil.which('ffprobe'),'ffprobe required before a POST')
    def test_uncertain_request_does_not_resubmit_and_recovers_from_history(self):
        api=ServiceDouble();api.fail_once=True
        with self.assertRaises(TimeoutError):
            self.act('record','--ids',self.a['id'],api=api)
        self.assertTrue(self.batch.note('pending',self.a).exists())
        with self.assertRaisesRegex(tool.Problem,'unknown outcome'):
            self.act('record','--ids',self.a['id'],api=api)
        self.assertEqual(len(api.posts),1)
        api.pages=[dict(history=[self.history_item(self.a,'original')],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=api)
        self.assertFalse(self.batch.note('pending',self.a).exists())
        self.act('record','--ids',self.a['id'],api=api)
        self.assertEqual(len(api.posts),1)

    def test_corrupt_cached_response_can_be_recovered_without_reposting(self):
        tool.dump(self.batch.note('pending',self.a),{'text':self.a['text']})
        tool.atomic(self.batch.note('responses',self.a),b'broken-json')
        api=ServiceDouble()
        api.pages=[dict(history=[self.history_item(self.a,'existing')],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=api)
        self.assertEqual(api.posts,[])
        self.assertFalse(self.batch.note('responses',self.a).exists())

    def test_concurrent_writers_and_invalid_audio_are_rejected(self):
        with tool.locked(self.work):
            with self.assertRaises(tool.Problem):
                self.act('record',api=ServiceDouble())
        with self.assertRaises(tool.Problem):
            self.batch.save(self.a,b'not a recording',{'source':'local import'})
        self.assertFalse(self.batch.note('receipts',self.a).exists())

    def test_cached_success_is_finished_without_a_new_network_request(self):
        if not shutil.which('ffmpeg') or not shutil.which('ffprobe'):
            self.skipTest('MP3 audio toolchain')
        encoded=subprocess.run(['ffmpeg','-v','error','-f','wav','-i','pipe:0','-codec:a','libmp3lame','-f','mp3','pipe:1'],
                    input=wav_fixture(),capture_output=True,check=True).stdout
        tool.dump(self.batch.note('pending',self.a),{'voice_id':tool.VOICE,'text':self.a['text'],'model_id':'eleven_v3'})
        tool.dump(self.batch.note('responses',self.a),{'audio_base64':base64.b64encode(encoded).decode(),'alignment':None})
        with patch.object(tool,'Service',side_effect=AssertionError('already downloaded')):
            self.act('record','--ids',self.a['id'])
        self.assertTrue(self.batch.existing(self.a))
        self.assertFalse(self.batch.note('responses',self.a).exists())
        self.assertFalse(self.batch.note('pending',self.a).exists())

    def test_original_history_id_survives_loss_of_local_audio(self):
        api=ServiceDouble()
        api.pages=[dict(history=[self.history_item(self.a,'original')],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=api)
        self.batch.existing(self.a)[0].unlink()
        api.pages=[dict(history=[self.history_item(self.a,'later'),self.history_item(self.a,'original')],has_more=False)]
        self.act('recover','--ids',self.a['id'],api=api)
        rec=tool.read_json(self.batch.note('receipts',self.a))
        self.assertEqual(rec['history_item_id'],'original')
        self.assertEqual(api.posts,[])

    def test_model_fallback_only_uses_available_tts_models(self):
        api=ServiceDouble()
        api.models=[{'model_id':'eleven_v4','can_do_text_to_speech':False},
                    {'model_id':'eleven_multilingual_v2','can_do_text_to_speech':True}]
        self.assertEqual(tool.choose_model(api,'auto'),'eleven_multilingual_v2')
        with self.assertRaises(tool.Problem):
            tool.choose_model(api,'eleven_v4')


if __name__=='__main__':
    unittest.main()
