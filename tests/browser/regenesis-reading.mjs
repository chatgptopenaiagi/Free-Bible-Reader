/** Use FBR_PUBLIC_PROFILE=1 for the public Romanian NT, or supply a personal RomCor test profile. */
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';

const base = new URL(process.env.READER_URL);
assert.equal(base.hostname, '127.0.0.1');
const directory = await mkdtemp(join(tmpdir(), 'fbr-reading-'));
const errors = [], external = [];
async function open() {
  const context = await chromium.launchPersistentContext(directory, {
    executablePath: process.env.BROWSER_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true, viewport: {width: 1280, height: 900}
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base.href);
  await page.waitForFunction(() => document.body.dataset.studioReady === 'true');
  return {context, page};
}
let {context, page} = await open();
const publicProfile = process.env.FBR_PUBLIC_PROFILE === '1';
const romanian = publicProfile ? 'ronbl' : 'romcor';
const biblePassages = [['Gen',1,1], ['Ps',23,1], ['John',3,16], ['Rev',22,21]];
const ntPassages = [['Matt',1,1], ['Luke',2,1], ...biblePassages.slice(2)];
const cases = {
  deu1912: ['Am Anfang', 'mein Hirte', 'die Welt geliebt', 'Die Gnade'],
  [romanian]: publicProfile ? ['Cartea genealogiei', 'În zilele acelea', 'Fiindcă atât', 'Harul Domnului'] :
    ['La început', 'Păstorul meu', 'Fiindcă atât', 'Harul Domnului']
};
try {
  if (process.env.FBR_EXPECT_EDITIONS) {
    assert.equal(await page.locator('#reader-edition option').count(), Number(process.env.FBR_EXPECT_EDITIONS));
  }
  for (const [edition, fingerprints] of Object.entries(cases)) {
    await page.locator('#reader-edition').selectOption(edition);
    await page.waitForFunction(id => JSON.parse(localStorage.getItem('free-bible-reader.position.v1')).edition === id, edition);
    const passages = edition === 'ronbl' ? ntPassages : biblePassages;
    for (const [i, [book, chapter, verse]] of passages.entries()) {
      await page.locator('.passage-jump input').fill(book + ' ' + chapter + ':' + verse);
      await page.locator('.passage-jump button').click();
      const paragraph = page.locator('.scripture-verse[data-reference="' + [book,chapter,verse].join('.') + '"]');
      await paragraph.waitFor();
      assert.ok((await paragraph.innerText()).includes(fingerprints[i]));
    }
    const query = edition === 'deu1912' ? ['König', 'Konig'] : ['păstorul', 'pastorul'];
    const results = [];
    for (const term of query) {
      const response = await page.request.post(new URL('/api/reader/search',base).href, {data: {edition, query:term, limit:5, offset:0}});
      assert.ok(response.ok());
      const found = await response.json();
      assert.ok(found.total > 0 && found.results.every(row => row.text && row.reference));
      results.push(found);
    }
    assert.deepEqual(results[0].results, results[1].results);
    assert.equal(results[0].total, results[1].total);
  }
  // Right-click a verse without first selecting it. Both annotations must bind to that verse.
  const ref = '.scripture-verse[data-reference="Rev.22.20"]';
  for (const action of ['bookmark','highlight']) {
    await page.locator(ref + ' [data-source-data]').click({button:'right'});
    await page.locator('#studio-context-menu [data-context-action=' + action + ']').click();
    if (action === 'highlight') await page.locator('#workspace-item-save').click();
    await page.waitForFunction(([selector,count]) => document.querySelectorAll(selector+' .studio-annotation-badge').length >= count,
      [ref,action === 'highlight' ? 2 : 1]);
  }
  await context.close();
  ({context, page} = await open());
  await page.waitForFunction(selector => document.querySelectorAll(selector+' .studio-annotation-badge').length >= 2,ref);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('free-bible-reader.position.v1')));
  assert.deepEqual([saved.edition,saved.book,String(saved.chapter),String(saved.selectedVerse)],[romanian,'Rev','22','20']);
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS', editions:Object.keys(cases),passages:8,folded_searches:4,
    persisted:['position','bookmark','highlight'], browser_relaunched:true,external_requests:external}));
} finally {
  await context.close();
}
