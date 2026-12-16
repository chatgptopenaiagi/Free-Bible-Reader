/** Confirm the reading-only policy on a test profile with a personal RomCor installation.
 * No Scripture text, browser screenshots or voice files are written to the report.
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';

const file=await fs.realpath(process.env.READER_RUNTIME_STATE);
assert.match(path.relative(process.cwd(),file),/^(build|evidence)[\\/]/);
assert.equal(process.env.FBR_ACCEPTANCE_PROFILE,'disposable');
const state=JSON.parse(await fs.readFile(file,'utf8'));
const base=new URL(state.url);
assert.equal(base.hostname,'127.0.0.1');
assert.equal((await (await fetch(new URL('api/health',base))).json()).pid,state.pid);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
const errors=[],external=[];
try{
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===base.origin||['blob:','data:'].includes(url.protocol))return route.continue();
    external.push(url.origin);return route.abort();
  });
  page.on('pageerror',err=>errors.push(String(err)));
  page.setDefaultTimeout(45000);
  const el=s=>page.locator(s).first();
  const search=k=>'[data-studio-key="search.'+k+'"]';
  const cancel=async selector=>el(selector).evaluate(node=>{
    const range=document.createRange();range.selectNodeContents(node);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    const blocked=['copy','cut','dragstart'].every(type=>!node.dispatchEvent(new Event(type,{bubbles:true,cancelable:true})));
    selection.removeAllRanges();return blocked;
  });
  await page.goto(base.href);
  await el('[data-studio-ready=true]').waitFor({state:'attached'});
  await el('#reader-edition').selectOption('romcor');
  await el('body.reader-restricted .scripture-verse').waitFor();
  assert.ok(await cancel('#reader-content .scripture-verse [data-source-data]'));
  assert.ok(await el('button[data-studio-key="action.print"]').isDisabled());
  await el('#reader-bible-query').fill('Ioan 3:16');
  await el('#reader-open-search').click();
  const row='.search-result[data-edition="romcor"][data-reference="John.3.16"]';
  await el(row).waitFor();
  assert.equal(await el(row).getAttribute('data-restricted'),'true');
  for(const key of ['share','copy','export'])assert.ok(await el(row+' '+search(key)).isDisabled(),key);
  assert.ok(await el(row+' '+search('listen')).isEnabled());
  assert.ok(await cancel(row+' .studio-search-text'));
  await el(row+' '+search('context')).click();
  await el(row+' .search-context .context-match').waitFor();
  assert.ok(await cancel(row+' .search-context p'));
  await el(row+' input[type=checkbox]').check();
  assert.ok(await el(search('exportSelected')).isDisabled());
  const created=page.waitForResponse(r=>r.url().endsWith('/workspace/create')&&r.request().method()==='POST');
  await el(row+' '+search('bookmark')).click();
  const {id}=await (await created).json();
  assert.ok(id);
  console.log('PASS Reader, result, context and bulk export protections, local listening remains enabled');
  await page.keyboard.press('Escape');
  await el('#reader-edition').selectOption('web');
  await el('body:not(.reader-restricted) .scripture-verse').waitFor();
  await el('.reader-quick-links [data-studio-key="core.bookmarks"]').click();
  const bookmark='#studio-workspace article[data-item-id="'+id+'"]';
  await el(bookmark).waitFor();
  assert.ok(await cancel(bookmark+' .studio-excerpt'));
  assert.ok(await el(bookmark+' [data-studio-key="workspace.export"]').isDisabled());
  await el(bookmark+' [data-studio-key="workspace.edit"]').click();
  await el('dialog[open] .studio-source[data-restricted=true]').waitFor();
  assert.ok(await cancel('dialog[open] .studio-source[data-restricted=true] p'));
  console.log('PASS Restricted bookmark retained its source policy on a different Bible');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}finally{
  await browser.close();
}
