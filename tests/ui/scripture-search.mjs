import test from 'node:test';
import assert from 'node:assert/strict';
import {readerSearchMode} from '../../workbench/studio/search.js';
import {spokenReference} from '../../workbench/studio/search-results.js';

test('reader bar treats a sentence as a phrase and preserves references, operators and short word lists',()=>{
  for(const s of ['Imparatia lui Dumnezeu','Împărăția lui Dumnezeu','  Fiul  lui Dumnezeu  ','in the beginning']){
    assert.equal(readerSearchMode(s),'phrase');
  }
  for(const s of ['credință dragoste','credință AND dragoste','iub*','John 3:16',
      '1 Corinteni 13','("viața veșnică" OR mântuire) AND Dumnezeu','"Fiul omului"']){
    assert.equal(readerSearchMode(s),'auto');
  }
});
test('spoken coordinates use the text language and retain a native verse range',()=>{
  for(const [language,chapter,verse] of [['ro-RO','capitolul','versetul'],['de','Kapitel','Vers'],['en','chapter','verse']]){
    const label=spokenReference({language,book_name:'A',chapter:3,label:'16–18'});
    assert.equal(label,['A',chapter,3,verse,'16 … 18'].join(' '));
  }
});
