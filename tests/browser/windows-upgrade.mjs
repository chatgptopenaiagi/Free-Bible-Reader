/** Seed a disposable 0.4.2-rc.1 Windows profile, then verify the same profile in 0.4.3. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';

const phase=process.argv[2];
assert.ok(['before','after'].includes(phase));
const before=phase==='before';
const profile=path.dirname(await fs.realpath(process.env.READER_RUNTIME_STATE));
assert.match(path.relative(process.cwd(),profile),/^build[\\/]upgrade-test-[A-Za-z0-9-]+$/);
const state=JSON.parse(await fs.readFile(path.join(profile,'runtime.json'),'utf8'));
const base=new URL(state.url);
assert.equal(base.hostname,'127.0.0.1');
assert.equal(base.protocol,'http:');
const health=await (await fetch(new URL('api/health',base))).json();
assert.equal(health.version,before?'0.3.5':'0.4.3');
assert.equal(state.pid,health.pid);
const receipt=path.join(profile,'before.json');
const context=await chromium.launchPersistentContext(path.join(profile,'browser'),{
  executablePath:process.env.BROWSER_EXECUTABLE,headless:true,viewport:{width:1440,height:940}
});
const page=context.pages()[0],errors=[];
page.setDefaultTimeout(75000);
const l=s=>page.locator(s);
page.on('pageerror',e=>errors.push(String(e)));
page.on('dialog',d=>d.accept());
await context.route('**/*',r=>new URL(r.request().url()).origin===base.origin||
  /^(blob|data):/.test(r.request().url())?r.continue():r.abort());
async function api(route,body){
  const res=await page.request.fetch(new URL('api/studio/'+route,base).href,
    body?{method:'POST',data:body}:{});
  const data=await res.json();
  if(!res.ok())throw Error(route+' '+JSON.stringify(data));
  return data;
}
async function waitJob(job){
  for(let i=0;i<720&&['QUEUED','RUNNING'].includes(job.state);i++){
    await page.waitForTimeout(500);
    job=await api('job?id='+job.id);
  }
  assert.equal(job.state,'COMPLETE',JSON.stringify(job.error));
  return job.result;
}
const sample='Păstrează cuvintele și semnele.';
const title='FBR-007 personal fixture';
const mi='ro_RO-mihai-medium';
const settings=()=>page.evaluate(()=>JSON.parse(localStorage['free-bible-reader.audio.v1']));
const position=()=>page.evaluate(()=>JSON.parse(localStorage['free-bible-reader.position.v1']));
async function privateImport(){
  const panel='#studio-import-dialog';
  const field=k=>l(panel+' [data-studio-key="library.'+k+'"]').locator('xpath=..').locator('input,select,textarea');
  const press=k=>l(panel+' button[data-studio-key="library.'+k+'"]').click();
  await l('#studio-menubar [data-menu=library] summary').click();
  await l('#studio-menubar [data-menu=library] button[data-studio-key="action.import"]').click();
  const file=path.join(profile,'fixture.csv');
  await fs.writeFile(file,'id,book,chapter,verse,text\n1,John,3,16,'+sample+'\n2,John,3,17,Al doilea verset.\n');
  await l(panel+' input[type=file]').setInputFiles(file);
  await press('inspect');
  await field('editionName').fill(title);
  await field('language').fill('ro');
  await field('license').fill('Private synthetic test fixture');
  await press('preview');
  await l(panel+' .studio-preview table').waitFor();
  await field('confirmImport').check();
  await press('start');
  await l(panel+' .studio-preview button[data-studio-key="library.read"]').click();
  await l('.scripture-verse').filter({hasText:sample}).first().waitFor();
  const id=await l('#reader-edition').inputValue();
  const item=(await api('library')).editions.find(e=>e.id===id);
  assert.equal(item.name,title);
  console.log('PASS Private edition imported through the previous reader');
  const source={edition_id:id,edition_name:title,book:'John',chapter:3,verse_start:16,
    verse_end:16,reference:'John.3.16',label:'16',selected_text:sample};
  for(const type of ['bookmarks','highlights','notes']){
    await api('workspace/create',{type,title,source,...(type==='highlights'?{color:'yellow'}:{}),
      ...(type==='notes'?{body:'Notă personală — ș ț ă â î'}:{})});
  }
  return id;
}
async function checkPrivate(id){
  const item=(await api('library')).editions.find(e=>e.id===id);
  assert.equal(item?.name,title);
  for(const type of ['bookmarks','highlights','notes']){
    const found=(await api('workspace?type='+type+'&limit=100')).items.find(i=>i.title===title);
    assert.equal(found?.source?.edition_id,id);
    assert.equal(found?.source?.selected_text,sample);
    if(type==='notes')assert.equal(found.body,'Notă personală — ș ț ă â î');
    if(type==='highlights')assert.equal(found.color,'yellow');
  }
  console.log('PASS Private edition, bookmark, highlight and Unicode note');
}
async function fingerprint(id){
  if(id!==mi)return 'system';
  const file=path.join(profile,'studio','voices',mi,mi+'.onnx');
  const hash=createHash('sha256').update(await fs.readFile(file)).digest('hex');
  assert.equal(hash.length,64);
  return hash;
}
try{
  let baseline;
  if(before){
    const prefs=process.env.FBR_UPGRADE_MIHAI==='1';
    if(prefs)await waitJob(await api('voice/install',{voice:mi}));
    baseline={voice:prefs?mi:'ro',provider:prefs?'piper':'espeak-ng',url:state.url};
  }else{
    baseline=JSON.parse(await fs.readFile(receipt,'utf8'));
    assert.equal(state.url,baseline.url);
  }
  await page.goto(base.href);
  await page.locator('[data-studio-ready=true]').first().waitFor({state:'attached'});
  await l('.scripture-verse').first().waitFor();
  if(before){
    baseline.id=await privateImport();
    await l('#studio-audio-provider').selectOption(baseline.provider);
    await l('#studio-audio-voice').selectOption(baseline.voice);
    await l('.scripture-verse[data-reference="John.3.16"] .verse-number').click();
    await page.waitForTimeout(600);
    baseline.sha256=await fingerprint(baseline.voice);
  }
  await checkPrivate(baseline.id);
  const positionSaved=await position();
  assert.equal(positionSaved.edition,baseline.id);
  assert.equal(positionSaved.book,'John');
  assert.equal(String(positionSaved.chapter),'3');
  assert.equal(String(positionSaved.selectedVerse),'16');
  assert.equal(await l('#reader-edition').inputValue(),baseline.id);
  assert.equal((await settings()).byLanguage.ro.voice,baseline.voice);
  assert.equal(await fingerprint(baseline.voice),baseline.sha256);
  console.log('PASS Translation, position, selected verse, voice preference and model checksum');
  if(!before){
    const v=(await api('voices')).voices.find(v=>v.provider===baseline.provider&&v.id===baseline.voice);
    assert.ok(v,'A second request must see the same installed voice during startup');
    assert.equal(v.installed,true);
    await l('#studio-player[data-catalog="ready"]').waitFor({state:'attached'});
    assert.equal(await l('#studio-audio-provider').inputValue(),baseline.provider);
    assert.equal(await l('#studio-audio-voice').inputValue(),baseline.voice);
    if(baseline.voice===mi)assert.equal(v.runtime_tested,true);
    await l('#reader-bible-query').fill('pastreaza');
    await l('#reader-open-search').click();
    assert.equal(await l('.search-result mark').first().textContent(),'Păstrează');
    await l('#studio-search-listen-all').click();
    await page.waitForFunction(()=>{const a=document.querySelector('#studio-audio-source');return !a.paused&&a.currentTime>.05;});
    const status=await l('#studio-audio-status').textContent();
    assert.match(status,baseline.voice===mi?/Mihai/:/eSpeak/i);
    console.log('PASS Folded search and playback on upgraded personal text');
  }
  assert.deepEqual(errors,[]);
  if(before)await fs.writeFile(receipt,JSON.stringify(baseline));
  await page.screenshot({path:path.join(profile,phase+'.png')});
  console.log('PASS',phase,health.version,baseline.provider);
}finally{
  await context.close();
}
