// Run on a disposable device after search-voice.js, with Mihai installed, in airplane mode.
const get=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,description,timeout=60000) {
  const end=Date.now()+timeout;
  do{if(test())return;await wait(150);}while(Date.now()<end);
  throw Error(description+' / '+get('#studio-audio-status')?.textContent);
}
function input(s,value) {
  const node=get(s);
  node.value=value;
  for(const name of ['input','change'])node.dispatchEvent(new Event(name,{bubbles:true}));
  if(node.value!==value)throw Error('Control value '+s);
}
const prefs=()=>JSON.parse(localStorage.getItem('free-bible-reader.audio.v1'));
const profile=()=>prefs().profiles.ro;
if(get('#reader-edition').value!=='ronbl'||prefs().byLanguage.ro.voice!=='ro_RO-mihai-medium')throw Error('Restart failed');
get('#studio-audio-settings').click();
await until(()=>get('#studio-playback-dialog').open,'Playback options');
input('#studio-playback-speed','2');
input('#studio-playback-gap','0');
get('#studio-playback-dialog').close();
await until(()=>Number(profile().speed)===2&&Number(profile().gap)===0,'Offline settings');
input('#reader-bible-query','Imparatia lui Dumnezeu');
get('#reader-open-search').click();
await until(()=>get('.search-result mark'),'Search');
if(!get('.search-message').textContent.includes('64'))throw Error('Expected the entire result set');
const played=[],started=Date.now();
let error=null,done=false;
document.addEventListener('reader:narration',e=>{
  const d=e.detail,card=get('.search-result.narrating');
  if(d.state==='error')error=d.message||'Audio failure';
  if(d.results&&d.finished)done=true;
  if(!d.results||d.state!=='playing'||played.at(-1)?.index===d.index)return;
  if(!d.message?.includes('Mihai'))error='Unexpected provider at '+d.index+' / '+d.message;
  if(d.index!==played.length||Number(card?.dataset.result)!==d.index)error='Result mismatch at '+d.index;
  played.push({index:d.index,ref:card?.dataset.reference});
});
get('#studio-search-listen-all').click();
await until(()=>done||error,'Playlist incomplete',830000);
if(error)throw Error(error);
const refs=played.map(v=>v.ref);
if(refs.length!==64||new Set(refs).size!==64||refs[0]!=='Matt.6.33'||refs.at(-1)!=='2Thess.1.5')
  throw Error('Wrong sequence '+JSON.stringify(refs));
return {voice:prefs().byLanguage.ro.voice,speed:profile().speed,elapsedMs:Date.now()-started,count:refs.length,refs};
