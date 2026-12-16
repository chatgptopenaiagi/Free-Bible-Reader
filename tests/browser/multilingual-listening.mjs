/** Real local synthesizers. Use a disposable profile with the three catalogue voices installed. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base=new URL(process.env.READER_URL);
assert.equal(base.hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
const page=await browser.newPage({viewport:{width:1500,height:1010}});
const l=s=>page.locator(s),click=s=>l(s).first().click(),prefix='#studio-search-';
const synth=[],errors=[],external=[];
const voices={grc:'grc',ro:'ro_RO-mihai-medium',de:'de_DE-thorsten-medium',en:'en_US-joe-medium'};
const labels={ro:'capitolul',de:'Kapitel',en:'chapter'};
const languages={grctr:'grc',ronbl:'ro',deu1912:'de',web:'en'};
const missing='hbo';
page.on('pageerror',e=>errors.push(String(e)));
page.on('request',req=>{
  if(req.url().endsWith('/audio/synthesize')){
    const request=req.postDataJSON();synth.push(request);console.log('Clip',request.expected_language,request.voice);
  }
});
await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin===base.origin||['data:','blob:'].includes(u.protocol))return r.continue();
  external.push(u.origin);return r.abort();
});
const row='.search-result';
const waitReady=()=>page.waitForSelector('[data-studio-ready=true]',{state:'attached'});
try{
  await page.addInitScript(()=>document.addEventListener('reader:narration',
    e=>{if(e.detail.results)window.lastResultPlayback=e.detail;}));
  await page.goto(base.href);await waitReady();await l('.scripture-verse').first().waitFor();
  await click('#reader-voice-center');
  for(const id of Object.values(voices).filter(id=>id!=='grc')){
    await l('#studio-voice-filter').fill(id);
    await click('[data-voice-default="'+id+'"]:enabled');
  }
  await page.keyboard.press('Escape');
  await page.reload();await waitReady();await l('.scripture-verse').first().waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('free-bible-reader.audio.v1')).byLanguage);
  for(const [code,id] of Object.entries(voices))if(code!=='grc')assert.equal(saved[code].voice,id);
  console.log('PASS Three language-specific Piper defaults survived reload');
  await page.keyboard.press('Control+f');
  await l(prefix+'query').fill('Ioan 3:16');
  await l(prefix+'edition').selectOption('chosen');
  const scope=prefix+'chosen input';
  const wanted=Object.keys(languages);
  for(const check of await l(scope).all())await check.setChecked(wanted.includes(await check.inputValue()));
  await l(prefix+'mode').selectOption('reference');
  await click(prefix+'submit');await l(row).nth(3).waitFor();
  const editions=await l(row).evaluateAll(rows=>rows.map(r=>r.dataset.edition));
  assert.deepEqual([...editions].sort(),[...wanted].sort());
  await click(prefix+'narration summary');
  await l(prefix+'spoken').check();await l(prefix+'skip').check();
  await click(prefix+'listen-all');
  await l('.search-transport').waitFor();
  await page.waitForFunction(()=>window.lastResultPlayback?.finished||window.lastResultPlayback?.state==='error',null,{timeout:150000});
  const resultState=await page.evaluate(()=>window.lastResultPlayback);
  assert.equal(resultState.state,'finished',resultState.message);
  assert.equal(resultState.skipped,0);
  const expected=editions.map(id=>languages[id]).filter(Boolean);
  assert.deepEqual(synth.map(s=>s.expected_language),expected);
  for(const s of synth){
    assert.equal(s.voice,voices[s.expected_language]);assert.equal(s.provider,s.expected_language==='grc'?'espeak-ng':'piper');
    if(labels[s.expected_language])assert.ok(s.text.includes(labels[s.expected_language]+' 3'));
  }
  console.log('PASS References and correct voice in visible order',expected,'including Ancient Greek');
  const result=l(row+'[data-edition="ronbl"]');
  await result.locator('summary').first().click();
  await result.locator('[data-studio-key="search.repeat"]').click();
  await l('.search-transport').waitFor();
  await page.waitForRequest(r=>r.url().endsWith('/audio/synthesize')&&synth.length>=6,{timeout:60000});
  await click('.search-transport [data-studio-key="audio.stop"]');
  assert.deepEqual(synth.slice(4).map(s=>s.voice),[voices.ro,voices.ro]);
  await l(prefix+'query').fill('Geneza 1:1');
  for(const check of await l(scope).all())await check.setChecked(['web',missing].includes(await check.inputValue()));
  await click(prefix+'submit');await l(row+'[data-edition="'+missing+'"]').waitFor();
  await click(prefix+'listen-all');
  await l('.search-transport').waitFor();
  await page.waitForFunction(()=>window.lastResultPlayback?.finished||window.lastResultPlayback?.state==='error',null,{timeout:60000});
  const skipped=await page.evaluate(()=>window.lastResultPlayback);
  assert.equal(skipped.state,'finished',skipped.message);
  assert.equal(skipped.skipped,1);
  assert.deepEqual(synth.slice(6).map(s=>s.voice),[voices.en]);
  console.log('PASS Explicitly skipped Biblical Hebrew without substituting a modern Hebrew voice');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS Repeated Romanian result, manual stop, no non-local browser requests');
}finally{
  await browser.close();
}
