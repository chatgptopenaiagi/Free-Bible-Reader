/** Real UI on a disposable reader profile. No publisher credentials, fixtures or mocked responses. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=fileURLToPath(new URL('../../',import.meta.url));
const statePath=await fs.realpath(process.env.READER_RUNTIME_STATE);
const profile=path.dirname(statePath);
const relative=path.relative(root,profile);
assert.ok(/^(build|evidence)[\\/]/i.test(relative),'Use a new test profile under build or evidence');
const state=JSON.parse(await fs.readFile(statePath,'utf8'));
const base=new URL(state.url);
assert.equal(base.hostname,'127.0.0.1');
assert.equal(base.protocol,'http:');
const health=await (await fetch(new URL('api/health',base))).json();
assert.equal(health.version,'0.4.3');
assert.equal(state.pid,health.pid);
assert.equal(process.env.FBR_ACCEPTANCE_PROFILE,'disposable','Enable only on a test profile');
const output=path.resolve(process.env.READER_EVIDENCE);
await fs.mkdir(output,{recursive:true});
const restart=process.argv.includes('--restart');
const context=await chromium.launchPersistentContext(path.join(profile,'edge-qa'),{
  executablePath:process.env.BROWSER_EXECUTABLE,headless:true,
  viewport:{width:1440,height:940},permissions:['clipboard-read','clipboard-write']
});
const page=context.pages()[0],errors=[],external=[],passed=[],prompts=[];
const results={pid:health.pid,version:health.version,kind:process.env.READER_RUNTIME_KIND,checks:passed,errors,external};
await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin===base.origin||['blob:','data:'].includes(u.protocol))return route.continue();
  external.push(u.origin);return route.abort();
});
page.on('pageerror',e=>errors.push(String(e)));
page.on('dialog',async d=>{
  if(d.type()==='prompt')return d.accept(prompts.shift()||'Cuvinte');
  if(['alert','confirm'].includes(d.type()))return d.accept();
  await d.dismiss();
});
const l=s=>page.locator(s),click=s=>l(s).first().click(),value=async s=>l(s).inputValue();
const wait=async s=>l(s).first().waitFor({state:'visible'});
const press=k=>page.keyboard.press(k);
const screen=async name=>page.screenshot({path:path.join(output,name+'.png')});
const check=name=>{passed.push(name);console.log('PASS',name);};
const audioSettings=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('free-bible-reader.audio.v1')));
const motion=()=>page.waitForFunction(()=>{const a=document.querySelector('#studio-audio-source');return !a.paused&&a.currentTime>.04;},null,{timeout:60000});
const row='.search-result',first=row+'[data-result="0"]',result='.search-result[aria-current="true"]';
const voice='ro_RO-mihai-medium',phrase='Imparatia lui Dumnezeu';
const favorite='[data-voice-favorite="'+voice+'"]',select='[data-voice-default="'+voice+'"]';
const sample='[data-voice-preview="'+voice+'"]';
const voiceFilter='#studio-voice-filter',query='#studio-search-query',mode='#studio-search-mode',panel='#studio-search-dialog';
const submit='#studio-search-submit',searchBody=panel+' .studio-dialog-body';
const button=(key)=>'[data-studio-key="search.'+key+'"]';
const play=(key)=>'.search-transport [data-studio-key="audio.'+key+'"]';
const waitReady=async()=>{
  await page.waitForSelector('[data-studio-ready=true]',{state:'attached',timeout:60000});
  await wait('.scripture-verse');
};
async function submitQuery(q,m='auto'){
  await l(query).fill(q);await l(mode).selectOption(m);
  await click(submit);await wait(submit+':enabled');await wait(m==='reference'?row:'.search-result mark');
}
async function chapter(){
  await page.waitForFunction(()=>document.querySelector('#reader-edition-label').textContent.includes('Liberă'));
}
async function launch(){
  await page.goto(base.href);
  await waitReady();
  if(!restart){
    await l('#quick-language').selectOption('ro');
    await page.waitForFunction(()=>document.querySelector('#reader-voice-center').textContent==='Centrul vocilor');
    await l('#reader-edition').selectOption('ronbl');
  }
  await chapter();
  assert.equal(await l('#reader-voice-center').textContent(),'Centrul vocilor');
  assert.equal(await value('#reader-edition'),'ronbl');
  assert.equal(await l('#testament-filter option[value=""]').textContent(),'Toate cărțile');
  assert.ok(await l('#testament-filter option[value=OT]').evaluate(option=>option.disabled));
  assert.ok((await l('#reader-bible-query').boundingBox()).width>125);
  assert.match(await l('#reader-bible-query').getAttribute('placeholder'),/Caută în Biblie/);
  check('Romanian reader and always-visible search');
  if(restart){
    const prefs=await audioSettings();
    assert.equal(prefs.byLanguage.ro.voice,voice);
    assert.ok(prefs.favorites.includes('piper|'+voice));
    assert.equal(prefs.profiles.ro.chapterGap,1400);
    assert.ok((await (await page.request.get(base.href+'api/studio/workspace?type=bookmarks&limit=1')).json()).total>=1);
    check('New process retained language, edition, voice, favorite, chapter pause and bookmark');
  }
  await screen('reader-ro');
}
async function voices(){
  await click('#reader-voice-center');await wait(voiceFilter);
  assert.match(await l(voiceFilter).getAttribute('placeholder'),/Caută vocea, țara, limba/);
  await l(voiceFilter).fill('Romania');
  await wait(sample+':enabled');
  assert.ok(await l('[data-voice="ro_RO-raluca-high"]').count());
  assert.equal(await l('[data-voice="de_DE-thorsten-medium"]').count(),0);
  await screen('voice-center-ro');
  for(const s of ['România','romana','Rumänien','Piper ro_RO','ro-RO','mih','miHAi','ro_RO-mihai-medium']){
    await l(voiceFilter).fill(s);await wait(sample);
  }
  await l(voiceFilter).fill('Mihai');
  assert.equal(await l('#studio-voice-list article').count(),1);
  check('Romania, Română, Rumänien, locale, combined terms, name and technical ID');
  if(!(await l(select).count())){
    assert.ok(!restart,'Missing offline voice after restart');
    await click(sample);
    await l(select+':enabled').waitFor({timeout:360000});
    await motion();await click('#studio-voice-preview-stop');
    check('Preview prompted for an explicit, verified download');
  }
  await click(select);
  if(await l(favorite).getAttribute('aria-pressed')!=='true')await click(favorite);
  assert.equal((await audioSettings()).byLanguage.ro.voice,voice);
  await click('[data-voice-tab=favorite]');await wait(sample);
  await click('[data-voice-tab=all]');
  await click('[data-studio-key="audio.sample"]');
  await l('#studio-voice-preview-text').fill('Înțelepciunea este mai de preț decât argintul. Şi lumina luminează în întuneric.');
  await click(sample);await motion();await click('#studio-voice-preview-stop');
  check('Editable Romanian sample reached the media element and stopped');
  await click('#studio-voices-dialog [data-studio-key="audio.playback"]');
  await wait('#studio-playback-chapterGap');
  if(!restart){
    await l('#studio-playback-chapterGap').fill('1400');await press('Tab');
    await l('#studio-playback-speed').focus();await press('End');
  }
  await press('Escape');await l('#studio-playback-dialog').waitFor({state:'hidden'});
  if(await l('#studio-voices-dialog').isVisible())await press('Escape');
  await l('#studio-voices-dialog').waitFor({state:'hidden'});
}
async function searchAndListen(){
  await l('#reader-bible-query').fill(phrase);await click('#reader-open-search');
  await wait(first+' mark');assert.equal(await value(query),phrase);
  assert.ok(await l('#studio-search-scope option[value=OT]').evaluate(option=>option.disabled));
  assert.ok(await l('#studio-search-scope option[value=NT]').evaluate(option=>!option.disabled));
  const automatic=await l('.search-message').innerText();
  assert.equal(await value(mode),'phrase');assert.match(automatic,/64/);
  assert.match(await l(first+' mark').first().innerText(),/Împărăția lui Dumnezeu/);
  await click(button('tryWords'));await wait(submit+':enabled');await wait(first+' mark');
  assert.equal(await value(mode),'words');assert.match(await l('.search-message').innerText(),/66/);
  check('Reader opens the accented phrase, with an explicit switch to all words in any order');
  await submitQuery(phrase,'phrase');
  const counts=await l('.search-totals [data-stat]').evaluateAll(items=>Object.fromEntries(items.map(n=>[n.dataset.stat,Number(n.querySelector('dd').textContent)])));
  assert.deepEqual(counts,{verses:64,occurrences:65,books:10,chapters:39,translations:1});
  assert.equal((await l(first+' mark').first().textContent()).toLowerCase(),'împărăția lui dumnezeu');
  assert.equal(await l(first).getAttribute('data-reference'),'Matt.6.33');
  results.search={automatic,counts};
  check('Original accented text, exact phrase, 64 verses and 65 occurrences');
  await screen('scripture-search-ro');
  await click('#studio-search-concordance>summary');
  await wait('#studio-search-concordance meter');
  assert.ok(await l('#studio-search-concordance meter').count()>=3);
  await screen('concordance-ro');
  await click('#studio-search-concordance>summary');
  check('Concordance and distribution');
  await click(first+' '+button('context'));await wait(first+' .search-context .context-match');
  assert.ok(await l(first+' .search-context p').count()>1);
  await click(first+' '+button('context'));
  if(!restart){
    const changed=page.waitForResponse(r=>r.url().includes('/workspace/create')&&r.request().method()==='POST');
    await click(first+' '+button('bookmark'));assert.ok((await changed).ok());
    check('Surrounding Scripture and bookmark');
  }
  await click('#studio-search-listen-all');await wait(first+'.narrating');await motion();
  const status=await l('#studio-audio-status').textContent();assert.match(status,/Mihai/i);
  await click(play('pause'));await wait(play('resume'));
  assert.ok(await l('#studio-audio-source').evaluate(a=>a.paused));
  await click(play('resume'));await motion();
  await wait(row+'.narrating[data-result="1"]');await motion();
  await click(play('next'));await wait(row+'.narrating[data-result="2"]');await motion();
  await click(play('previous'));await wait(row+'.narrating[data-result="1"]');await motion();
  await click(play('stop'));await l('.search-transport').waitFor({state:'hidden'});
  check('Mihai, progress, pause, resume, automatic advance, next, previous and stop');
  await press('F3');await wait(result+'[data-result="2"]');
  await press('Shift+F3');await wait(result+'[data-result="1"]');
  const chosen=row+'[data-result="12"]';
  await l(chosen).evaluate(n=>n.scrollIntoView({block:'center'}));
  const top=await l(searchBody).evaluate(e=>e.scrollTop);
  const ref=await l(chosen).getAttribute('data-reference');
  await click(chosen+' '+button('read'));
  await wait('.scripture-verse[data-reference="'+ref+'"]');
  await click('#reader-return-to-results');await wait(result+'[data-result="12"]');
  const back=await l(searchBody).evaluate(e=>e.scrollTop);
  assert.ok(Math.abs(top-back)<6,'Scroll position '+top+' -> '+back);
  assert.equal(await value(mode),'phrase');assert.equal(await value(query),phrase);
  await click(button('next'));await wait(row+'[data-result="25"]');
  await press('Shift+F3');await wait(result+'[data-result="24"]');
  await press('Escape');await l(panel).waitFor({state:'hidden'});
  await press('Control+f');await wait(query);
  assert.ok(await l(query).evaluate(n=>n===document.activeElement));
  check('Verse, selected card, scroll, pagination, Ctrl+F, F3, Shift+F3 and Escape');
}
async function tools(){
  await l(query).fill('Dumnezeu');
  await click('#studio-search-index>summary');
  for(const action of ['build','verify','remove','rebuild']){
    const b='[data-index-action="'+action+'"]';
    await click(b);await wait(b+':enabled');await wait('.search-index-summary p');
    if(action!=='remove')assert.match(await l('.search-index-summary').textContent(),/7958/);
  }
  check('Build, verify, remove and rebuild the Romanian index');
  await click('#studio-search-index>summary');
  await l(query).fill('Dumnezeu AND (');await l(mode).selectOption('boolean');await click(submit);await wait(submit+':enabled');
  assert.match(await l('.search-message').innerText(),/parantezele/);
  await submitQuery('Ioan 3,16-18','reference');
  assert.equal(await l(row).count(),3);
  assert.equal(await l(first).getAttribute('data-reference'),'John.3.16');
  await click('#studio-search-filters>summary');await l('#studio-search-within').fill('Dumnezeu');
  await submitQuery('lume','words');assert.ok(await l(row).count());
  check('Explicit syntax errors, Romanian range and search within results');
  await click('#studio-search-history>summary');
  await l('#studio-search-collection').fill('Cercetare');
  await click(button('saveSearch'));
  await wait('.search-saved-item '+button('star'));await click('.search-saved-item '+button('star'));
  await wait('.search-saved-item '+button('unstar'));
  prompts.push('Lume și Dumnezeu');
  await click('.search-saved-item '+button('rename'));
  await wait('.search-saved-item button:has-text("Lume și Dumnezeu")');
  await click('.search-saved-item button:has-text("Lume și Dumnezeu")');
  await wait('#studio-search-within');
  assert.equal(await value('#studio-search-within'),'Dumnezeu');
  assert.equal(await value(query),'lume');
  const history=async()=> (await (await page.request.get(base.href+'api/studio/workspace?type=history&limit=1')).json()).total;
  const before=await history();
  await l('#studio-search-private').check();
  await submitQuery('credinta','words');
  assert.equal(await history(),before);
  assert.ok(await l(button('saveSearch')).isDisabled());
  await l('#studio-search-private').uncheck();
  check('Saved query, collection, rename, favorite, filter restore and private search');
  await press('Escape');await l(panel).waitFor({state:'hidden'});
}
try{
  page.setDefaultTimeout(20000);
  await launch();await voices();await searchAndListen();
  if(!restart)await tools();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  check('No external page requests and no JavaScript errors');
  results.status='PASS';
}catch(e){
  results.status='FAIL';results.failure=String(e.stack||e);
  await screen('failure').catch(()=>{});console.error(e);process.exitCode=1;
}finally{
  await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(results,null,2));
  await context.close();
}
