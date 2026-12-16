// Real browser controls, Android playback and read-only search after an offline restart.
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,description,timeout=60000){
  const deadline=Date.now()+timeout;
  do{const ok=test();if(ok)return ok;await wait(140);}while(Date.now()<deadline);
  throw Error(description+' / '+$('.search-message')?.textContent+' / '+$('#studio-audio-status')?.textContent);
}
function choose(s,val,event='change'){
  const f=$(s);f.value=val;
  if(f.value!==val)throw Error('Missing '+val);
  f.dispatchEvent(new Event(event,{bubbles:true}));
}
const pref=()=>JSON.parse(localStorage.getItem('free-bible-reader.audio.v1'));
if($('#reader-edition').value!=='ronbl'||$('#quick-language').value!=='ro'||pref().byLanguage.ro.voice!=='ro_RO-mihai-medium')throw Error('Offline restoration failed');
if($('#reader-bible-query').getBoundingClientRect().width<90)throw Error('Search hidden');
choose('#reader-bible-query','Imparatia lui Dumnezeu','input');
$('#reader-open-search').click();
await until(()=>$('.search-result mark'),'initial results');
const initial=$('.search-message').textContent;
if(!initial.includes('64')||!$('.search-result mark').textContent.includes('Împărăția lui Dumnezeu'))
  throw Error('Reader did not prefer a continuous phrase');
choose('#studio-search-mode','phrase');
$('#studio-search-submit').click();
await until(()=>!$('#studio-search-submit').disabled&&$('.search-result mark'),'exact phrase');
const counts=Object.fromEntries([...document.querySelectorAll('.search-totals [data-stat]')].map(e=>[e.dataset.stat,Number(e.querySelector('dd').textContent)]));
if(counts.verses!==64||counts.occurrences!==65)throw Error(JSON.stringify(counts));
const first=$('.search-result'),match=first.querySelector('mark').textContent;
if(match.toLocaleLowerCase('ro')!=='împărăția lui dumnezeu')throw Error(match);
const bookmarks=async()=>(await (await fetch('/api/studio/workspace?type=bookmarks&limit=1')).json()).total;
const before=await bookmarks();
first.querySelector('[data-studio-key="search.bookmark"]').click();
await wait(900);if(await bookmarks()!==before+1)throw Error('Bookmark not saved');
$('#studio-search-listen-all').click();
const motion=()=>!$('#studio-audio-progress').hidden&&$('#studio-audio-progress').value>0;
const audio=s=>$('.search-transport [data-studio-key="audio.'+s+'"]');
await until(()=>motion()&&$('.search-result.narrating[data-result="0"]'),'real playback');
const current=$('#studio-audio-status').textContent;if(!current.includes('Mihai'))throw Error(current);
audio('pause').click();await wait(700);
const paused=$('#studio-audio-progress').value;await wait(700);
if(!audio('pause').hidden||$('#studio-audio-progress').value!==paused)throw Error('Pause');
audio('resume').click();await until(()=>$('#studio-audio-progress').value>paused,'resume');
await until(()=>motion()&&$('.search-result.narrating[data-result="1"]'),'auto advance');
audio('next').click();await until(()=>motion()&&$('.search-result.narrating[data-result="2"]'),'skip forward');
audio('previous').click();await until(()=>motion()&&$('.search-result.narrating[data-result="1"]'),'skip back');
audio('stop').click();await wait(500);
const second=$('.search-result[data-result="1"]'),ref=second.dataset.reference;
second.querySelector('[data-studio-key="search.read"]').click();
await until(()=>!$('#studio-search-dialog').open&&$('.scripture-verse[data-reference="'+ref+'"]'),'open result');
await wait(400);$('#reader-return-to-results').click();await wait(350);
if(!$('#studio-search-dialog').open||$('.search-result.is-current').dataset.reference!==ref||$('#studio-search-query').value!=='Imparatia lui Dumnezeu')throw Error('return');
first.scrollIntoView({block:'center'});
const body=$('#studio-search-dialog .studio-dialog-body');
if(body.scrollWidth>body.clientWidth+1)throw Error('horizontal overflow');
return {initial,counts,match,first:first.dataset.reference,next:ref,paused,current,bookmarkCount:await bookmarks(),lang:document.documentElement.lang};
