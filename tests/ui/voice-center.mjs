import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {describeVoice,filterVoices,voiceKey,previewText,chooseDefaultVoice,foldLabel,voiceChoices} from '../../workbench/studio/voice-catalog.js';
import {splitSentences,utteranceParts} from '../../workbench/studio/audio.js';

const manifest=JSON.parse(await fs.readFile(new URL('../../studio/voice_manifest.json',import.meta.url),'utf8'));
const native=(id,language)=>({id,provider:'android-native',name:id,installed:true,network_required:false,language});
const raw=[...manifest.voices.map(v=>({...v,managed:true,installed:v.name==='Mihai',runtime_tested:v.name==='Mihai',runtime_available:true})),
 native('Vienna Test','de_AT'),native('Deutsch','de'),native('Lessac','en_US'),native('Simona','ro'),
 {...native('online','ro-RO'),network_required:true},{...native('test','fr-FR'),gender:'male'}];
const prefs={favorites:[voiceKey(raw[0])],used:{'android-native|Simona':12}};
test('Android numeric voice ratings coexist with Piper quality names and remain selectable',()=>{
 const voices=[...raw,...[500,300,300,100].map(quality=>({...native('rating '+quality,'ro-RO'),quality}))]
   .map(v=>describeVoice(v,'ro',prefs));
 const options=voiceChoices(voices,'quality',v=>v.quality,'ro');
 assert.deepEqual(options.map(([v])=>v),['100','300','500','high','medium']);
 assert.equal(filterVoices(voices,{quality:'300'}).length,2);
 assert.ok(filterVoices(voices,{quality:'medium'}).some(v=>v.name==='Mihai'));
});
function find(query,filters={},ui='en'){
 return filterVoices(raw.map(v=>describeVoice(v,ui,prefs)),{query,...filters},ui);
}
test('real Mihai pin found by country, language, locale, engine, multi-part ID and partial name',()=>{
 for(const lang of ['en','de','ro'])for(const q of ['Romania','România','România','Romanian','Română','Romana','Rumänisch','Rumänien','RO','ro-RO','ro_RO','Mihai','ro ro','mi','mih','mi medie','mittel Mihai','Piper','ro_RO-mihai-medium','Romania Piper MiH'])
  assert.ok(find(q,{},lang).some(v=>v.name==='Mihai'),lang+' '+q);
 assert.equal(find('Raluca')[0].name,'Raluca');
 assert.equal(foldLabel('Ş Ţ ș ț ă â î'),'s t s t a a i');
 assert.notEqual(foldLabel('Țară',false),foldLabel('Tara',false));
});
test('language and region are independent in all three display languages',()=>{
 for(const s of ['Austria','Österreich','de-AT'])assert.deepEqual(find(s).map(v=>v.id),['Vienna Test']);
 for(const s of ['German','Deutsch'])assert.ok(find(s).some(v=>v.id==='Deutsch'));
 for(const s of ['Germany','Deutschland','de-DE','Thorsten'])assert.ok(find(s).some(v=>v.name==='Thorsten'));
 for(const [q,region] of [['United States','US'],['United Kingdom','GB'],['en-GB','GB'],['en-US','US']])
  assert.ok(find(q).some(v=>v.region===region));
 assert.ok(!find('Romania').some(v=>v.id==='Simona'));
 assert.equal(find('Lessac')[0].provider,'android-native');
});
test('locale pairs require a country and an Android technical identifier stays searchable',()=>{
 const system=describeVoice(native('ro-ro-x-vfv-local','ro-RO'));
 assert.equal(filterVoices([system],{query:'ro-RO-x-vfv-local'}).length,1);
 assert.ok(find('ro ro').every(v=>v.code==='ro' && v.region==='RO'));
 assert.deepEqual(find('de at').map(v=>v.id),['Vienna Test']);
});

test('actual installation, offline, favorite, quality and gender filters intersect',()=>{
 assert.deepEqual(find('',{offline:true,installed:true,language:'ro',engine:'piper',quality:'medium',country:'RO'}).map(v=>v.name),['Mihai']);
 assert.equal(find('favorite')[0].name,'Mihai');
 assert.equal(find('',{tab:'favorite'}).length,1);
 assert.ok(find('download',{tab:'ro'}).every(v=>v.downloadable&&v.code==='ro'));
 assert.ok(!find('male').some(v=>v.gender==='female'));
 assert.equal(find('Mihai',{gender:'male'}).length,0);
 assert.equal(find('unknown voice ZXQ').length,0);
 assert.equal(find('female',{tab:'download'}).length,5);
 assert.equal(find('',{sort:'recent'})[0].id,'Simona');
 assert.ok(find('ro',{offline:true}).every(v=>v.id!=='online'));
});
test('no automatic network or failed runtime fallback and intact Romanian sentence boundaries',()=>{
 const online=raw.find(v=>v.id==='online');
 assert.equal(chooseDefaultVoice([online],'ro'),null);
 assert.equal(chooseDefaultVoice([online],'ro',{provider:'android-native',voice:'online'}),online);
 assert.equal(chooseDefaultVoice([{...raw[0],runtime_tested:false}],'ro'),null);
 const s=previewText('ro','de')+' Credința, nădejdea și dragostea.';
 const parts=splitSentences(s,'ro');assert.equal(parts.length,2);assert.equal(parts.join(''),s);
});

test('long Android clips are bounded, ordered and preserve all text and combining marks',()=>{
 const text=('Înțelepciunea este mai de preț decât argintul. Şi lumina luminează în întuneric. ').repeat(7);
 const parts=utteranceParts(text,'ro',0,true);
 assert.ok(parts.length>2);assert.equal(parts.join(''),text);
 assert.deepEqual(utteranceParts(text,'ro',0,false),[text]);
 const run='a'.repeat(159)+'ș\u0301'+'ă'.repeat(165);
 const split=utteranceParts(run,'ro',0,true);
 assert.equal(split.join(''),run);
 assert.ok(split.every(s=>Array.from(s).length<=161&&!/^\p{M}/u.test(s)));
});
