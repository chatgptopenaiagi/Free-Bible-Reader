/** Current desktop workbench, including rights-aware export and touch layout. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base = new URL(process.env.READER_URL);
assert.equal(base.hostname,'127.0.0.1');
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE ||
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try {
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  await page.goto(base.href);
  await page.waitForFunction(()=>document.body.dataset.studioReady==='true');
  for (const edition of ['deu1912','romcor']) {
    await page.locator('#reader-edition').selectOption(edition);
    await page.waitForFunction(id=>JSON.parse(localStorage.getItem('free-bible-reader.position.v1')).edition===id,edition);
    await page.locator('.passage-jump input').fill('John 3:16');
    await page.locator('.passage-jump button').click();
    const text=page.locator('.scripture-verse[data-reference="John.3.16"] [data-source-data]');
    await text.click({button:'right'});
    await page.locator('[data-context-action="export"]').click();
    await page.locator('#studio-export[open]').waitFor();
    await page.locator('#export-format').selectOption('md');
    if (edition==='romcor') {
      await page.waitForFunction(()=>document.querySelector('#export-create').disabled &&
        document.querySelector('#export-status').textContent.includes('restricted'));
    } else {
      await page.locator('#export-create').click();
      const link=page.locator('#export-download');
      await link.waitFor();
      const response=await page.request.get(new URL(await link.getAttribute('href'),base).href);
      assert.match(response.headers()['content-type'],/^text\/markdown/);
      const body=await response.text();
      assert.ok(body.startsWith('# ') && body.includes('die Welt geliebt') && body.includes('Lutherbibel'));
    }
    await page.locator('#studio-export > header button').click();
  }
  await page.locator('#settings-open').click();
  for (const mode of ['dark','light','contrast']) {
    await page.locator('#setting-themeMode').selectOption(mode);
    assert.equal(await page.locator('#setting-themeMode').inputValue(),mode);
  }
  await page.locator('#setting-reducedMotion').check();
  for (const [id,value] of [['scriptureFontScale','1.65'],['lineHeight','2.1']]) {
    await page.locator('#setting-'+id).fill(value);
  }
  await page.locator('#settings-close').click();
  await page.reload();
  await page.waitForFunction(()=>document.body.dataset.studioReady==='true');
  const actual=await page.evaluate(()=>{
    const style=getComputedStyle(document.documentElement);
    return [document.documentElement.dataset.uiReducedMotion,style.getPropertyValue('--ui-line-height').trim(),
      style.getPropertyValue('--ui-scripture-font-scale').trim()];
  });
  assert.deepEqual(actual,['true','2.1','1.65']);
  await page.setViewportSize({width:390,height:844});
  const hit=await page.locator('.verse-number').first().boundingBox();
  assert.ok(hit.width>=44 && hit.height>=44);
  await page.locator('#open-scripture-shelf').click();
  const shelf=page.locator('#scripture-shelf');
  await shelf.locator('input[type=search]').fill('luther');
  assert.equal(await shelf.locator('.edition-card:visible').count(),1);
  assert.ok(await shelf.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
  console.log(JSON.stringify({status:'PASS',markdown:'Luther 1912',restricted:'RomCor',themes:3,
    restored:['type size','line spacing','reduced motion'],touch_target:hit.width,filtered_editions:1}));
} finally {
  await browser.close();
}
