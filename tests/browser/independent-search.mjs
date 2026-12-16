// Hold or fail voice discovery while an actual edition is read, searched and opened.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const target=new URL(process.env.READER_URL);
assert.equal(target.hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
try {
  for(const mode of ['held','unavailable']){
    const page=await browser.newPage({viewport:{width:1250,height:900}});
    const errors=[],unexpected=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(15000);
    let release,calls=0,playback=0;
    const gate=new Promise(resolve=>{release=resolve;});
    let recovering=false;
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(!['data:','blob:'].includes(url.protocol)&&url.origin!==target.origin){
        unexpected.push(url.hostname);return route.abort();
      }
      if(url.pathname==='/api/studio/audio/synthesize')playback++;
      if(url.pathname==='/api/studio/voices'&&!recovering){
        calls++;
        if(mode==='held')await gate;
        else return route.fulfill({status:503,json:{error:'No speech engine'}});
      }
      return route.continue();
    });
    try {
      await page.goto(target.href,{waitUntil:'domcontentloaded'});
      await page.locator('body[data-studio-ready=true]').waitFor({state:'attached'});
      assert.ok(calls>0);
      await page.locator('#reader-edition').selectOption('ronbl');
      await page.waitForFunction(()=>document.querySelector('#reader-edition-label').textContent.includes('Liberă'));
      await page.locator('#reader-bible-query').fill('Imparatia lui Dumnezeu');
      await page.locator('#reader-bible-query').press('Enter');
      const card=page.locator('.search-result[data-result="0"]');
      await card.locator('mark').first().waitFor();
      assert.match(await card.textContent(),/Împărăția lui Dumnezeu/i);
      const stats=await page.locator('#studio-search-dialog').textContent();
      assert.match(stats,/64/);
      if(mode==='held'){
        await card.locator('[data-studio-key="search.listen"]').click();
        await page.locator('.search-transport [data-studio-key="audio.stop"]:enabled').click();
      }
      await card.locator('[data-studio-key="search.read"]').click();
      await page.locator('.scripture-verse[data-reference="Matt.6.33"]').waitFor();
      assert.equal(playback,0);
      console.log('PASS Scripture search, original text and navigation with voice discovery '+mode);
      if(mode==='unavailable')await page.locator('#studio-player[data-catalog="unavailable"]').waitFor({state:'attached'});
      recovering=true;release();
      await page.locator('#reader-voice-center').click();
      await page.locator('#studio-voice-filter').fill('Mihai');
      await page.locator('[data-voice-preview="ro_RO-mihai-medium"]:enabled').waitFor({timeout:90000});
      assert.equal(playback,0);
      assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
      console.log('PASS Voice Center recovers independently without starting cancelled playback');
    } finally {release();await page.close();}
  }
} finally {await browser.close();}
