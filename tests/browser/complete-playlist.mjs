/** Play the real three-page Romanian result set at a user-adjustable 2x rate. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';

const target=new URL(process.env.READER_URL);
assert.equal(target.hostname,'127.0.0.1');
assert.equal(process.env.FBR_ACCEPTANCE_PROFILE,'disposable');
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
const page=await browser.newPage({viewport:{width:1440,height:940}});
const errors=[],requests=[],failures=[],out=process.env.READER_EVIDENCE;
page.on('response',async response=>{
  const u=new URL(response.url());if(u.origin!==target.origin||!u.pathname.startsWith('/api/studio/'))return;
  if(response.ok()&&!u.pathname.endsWith('/job'))return;
  const body=await response.json().catch(()=>null);
  if(!response.ok()||body?.state==='FAILED'){
    const record={status:response.status(),path:u.pathname,code:body?.error?.code||body?.code,kind:body?.kind};
    failures.push(record);console.log('Operation failed',JSON.stringify(record));
  }
});
const start=new Date().toISOString();
await fs.mkdir(out,{recursive:true});
page.setDefaultTimeout(75000);
page.on('pageerror',e=>errors.push(String(e)));
page.on('console',m=>{if(m.text().startsWith('Played '))console.log(m.text());});
await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==target.origin){errors.push(u.origin);return route.abort();}
  if(u.pathname.endsWith('/audio/synthesize')){
    const p=route.request().postDataJSON();requests.push({language:p.expected_language,voice:p.voice,speed:p.speed});
  }
  return route.continue();
});
const l=s=>page.locator(s);
try{
  await page.goto(target.href+'?lang=ro');
  await page.waitForSelector('[data-studio-ready=true]',{state:'attached'});
  await l('#reader-edition').selectOption('ronbl');
  await l('#studio-edition-note').waitFor();
  await l('#reader-voice-center').click();
  await l('#studio-voice-filter').fill('Mihai');
  await l('[data-voice-default="ro_RO-mihai-medium"]').click();
  await l('#studio-voices-dialog [data-studio-key="audio.playback"]').click();
  await l('#studio-playback-speed').focus();await page.keyboard.press('End');
  await l('#studio-playback-gap').focus();await page.keyboard.press('Home');
  await page.keyboard.press('Escape');
  if(await l('#studio-voices-dialog').isVisible())await page.keyboard.press('Escape');
  await l('#reader-bible-query').fill('"Imparatia lui Dumnezeu"');await l('#reader-open-search').click();
  await l('.search-result mark').first().waitFor();
  await page.evaluate(()=>{
    window.runRecord={played:[],ended:0};
    document.addEventListener('reader:narration',e=>{
      const d=e.detail,card=document.querySelector('.search-result.narrating');
      if(d.results&&d.finished)window.runRecord.done=true;
      if(d.state==='error')window.runRecord.error=d.message;
      if(!d.results||d.state!=='playing'||window.runRecord.played.at(-1)?.index===d.index)return;
      const record={index:d.index,ref:card?.dataset.reference,card:Number(card?.dataset.result)};
      window.runRecord.played.push(record);
      console.log('Played '+(d.index+1)+' '+record.ref);
    });
    document.querySelector('#studio-audio-source').addEventListener('ended',()=>window.runRecord.ended++);
  });
  await l('#studio-search-listen-all').click();
  await page.waitForFunction(()=>window.runRecord.done||window.runRecord.error,null,{timeout:1500000});
  const result=await page.evaluate(()=>window.runRecord);
  await fs.writeFile(path.join(out,'playlist.json'),JSON.stringify({start,end:new Date().toISOString(),result,errors,requests,failures},null,2));
  assert.equal(result.error,undefined);
  assert.equal(result.ended,64);
  assert.equal(requests.length,64);
  assert.ok(requests.every(v=>v.voice==='ro_RO-mihai-medium'&&v.language==='ro'&&v.speed===2));
  assert.equal(new Set(result.played.map(v=>v.ref)).size,64);
  assert.ok(result.played.every((v,i)=>v.index===i&&v.card===i));
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  console.log('PASS All 64 passages played in order with Mihai, including both page transitions');
}finally{await browser.close();}
