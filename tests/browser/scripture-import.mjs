import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base=new URL(process.env.READER_URL);
assert.equal(base.hostname,'127.0.0.1');
const passage=await fetch(new URL('api/reader/chapter?edition=deu1912&book=John&chapter=3',base)).then(r=>r.json());
const original=passage.verses[15].text;
const xml='<verseFile><v b="JHN" c="3" v="16">'+original.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</v></verseFile>';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try{
  const page=await browser.newPage();
  await page.goto(new URL('?lang=en',base).href);
  await page.locator('#import-scripture').click();
  const dlg=page.locator('#studio-import-dialog[open]');
  await dlg.locator('input[type=file]').setInputFiles({name:'Luther-1912-John-3-16.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
  await dlg.locator('[data-library-inspect]').click();
  await dlg.locator('[data-studio-key="library.preview"]').click();
  assert.equal(await dlg.locator('tbody tr td').last().innerText(),original.trim());
  await dlg.getByRole('checkbox',{name:/I reviewed the preview/}).check();
  await dlg.locator('[data-studio-key="library.start"]').click();
  await dlg.locator('[data-studio-key="library.read"]').click();
  await page.waitForFunction(()=>document.querySelector('#reader-edition').value.startsWith('personal:'));
  assert.equal(await page.locator('#reader-content [data-source-data]').textContent(),original);
  await page.goto(new URL('?lang=de',base).href);
  await page.locator('#open-scripture-shelf').waitFor();
  assert.equal(await page.locator('#open-scripture-shelf').innerText(),'Bibelbibliothek');
  await page.evaluate(()=>{
    const key='biblia.ui.preferences.v2',saved=JSON.parse(localStorage.getItem(key));
    saved.preferences.themeMode='dark';saved.preferences.scriptureFontScale=1.5;localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.dataset.uiTheme==='dark');
  await page.locator('#reader-edition').selectOption('deu1912');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('free-bible-reader.position.v1')).edition==='deu1912' && document.querySelector('#reader-chapter')?.value==='3' && document.querySelector('#reader-next')?.disabled===false);
  await page.locator('#reader-heading').focus();
  await page.keyboard.press(']');
  await page.waitForFunction(()=>document.querySelector('#reader-chapter')?.value==='4');
  console.log('PASS: XML upload, mapped preview, local import, exact verse, German UI, dark mode, keyboard chapter navigation');
}finally{await browser.close();}
