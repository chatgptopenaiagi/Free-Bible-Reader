/** Exercise the running reader using real installed Piper models and a fresh browser profile. */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const base = new URL(process.env.READER_URL);
assert.ok(base.protocol === 'http:' && ['localhost','127.0.0.1'].includes(base.hostname));
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright-core');
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required']
});
const context = await browser.newContext({viewport:{width:1440,height:1000}});
const external = [], errors = [], requests = [];
await context.route('**/*', route => {
  const url = new URL(route.request().url());
  if(url.origin === base.origin || ['data:','blob:'].includes(url.protocol)) return route.continue();
  external.push(url.origin);
  return route.abort();
});
const page = await context.newPage();
page.setDefaultTimeout(45000);
page.on('pageerror', error => errors.push(error.message));
page.on('request', request => {
  if(request.method()==='POST' && request.url().endsWith('/api/studio/audio/synthesize')) requests.push(request.postDataJSON());
});
async function active(reference) {
  await page.waitForFunction(ref => {
    const media=document.querySelector('#studio-audio-source');
    return media && !media.paused && media.currentTime>0 && document.querySelector('.scripture-verse.narrating')?.dataset.reference===ref;
  },reference,{timeout:60000});
}
try {
  await page.goto(base.href);
  await page.locator('body[data-studio-ready=true]').waitFor();
  for(const [edition,model,lang] of [
    [process.env.FBR_ROMANIAN_EDITION || 'romcor','ro_RO-mihai-medium','ro'],
    [process.env.FBR_GERMAN_EDITION || 'deu1912','de_DE-thorsten-medium','de']
  ]){
    const readerEdition=page.locator('#reader-edition'), book=page.locator('#reader-book'), chapter=page.locator('#reader-chapter');
    await readerEdition.selectOption(edition);
    await page.waitForFunction(model=>document.querySelector('#studio-audio-voice')?.value===model,model);
    await book.selectOption('Ps');
    await page.locator('#reader-chapter option[value="117"]').waitFor({state:'attached'});
    await chapter.selectOption('117');
    const last=page.locator('#reader-content .scripture-verse[data-reference="Ps.117.2"]');
    await last.locator('button').first().click();
    await page.locator('#studio-audio-settings').click();
    await page.locator('#studio-playback-scope').selectOption('continuous');
    await page.locator('#studio-playback-speed').fill('2');
    await page.locator('#studio-playback-begin').click();
    await active('Ps.117.2');
    await active('Ps.118.1');
    assert.equal(requests.at(-1).voice,model);
    await page.locator('#studio-audio-stop').click();
    await page.reload();
    await page.locator('body[data-studio-ready=true]').waitFor();
    await page.locator('#studio-audio-settings').click();
    const resume=page.locator('#studio-resume-listening');
    assert.match(await resume.innerText(),/Ps\.118\.1/);
    await resume.click();
    await active('Ps.118.1');
    assert.equal(requests.at(-1).voice,model);
    await page.locator('#studio-audio-stop').click();
    await page.locator('#studio-audio-provider').selectOption('espeak-ng');
    await page.locator('#studio-audio-voice').selectOption(lang);
    await page.reload();
    await page.locator('body[data-studio-ready=true]').waitFor();
    assert.equal(await page.locator('#studio-audio-voice').inputValue(),lang);
    await page.locator('#studio-audio-settings').click();
    await page.locator('#studio-resume-listening').click();
    await active('Ps.118.1');
    assert.equal(requests.at(-1).provider,'espeak-ng');
    assert.equal(requests.at(-1).voice,lang);
    await page.locator('#studio-audio-stop').click();
    console.log(JSON.stringify({edition,model,from:'Ps.117.2',advanced:'Ps.118.1',resumed:'Ps.118.1',persistentAlternate:lang}));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('Both editions passed. External browser requests: 0. JavaScript errors: 0.');
} finally {
  await browser.close();
}
