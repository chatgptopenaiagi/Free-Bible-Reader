// UI on the installed APK. Only on a dedicated, network-enabled acceptance emulator.
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,description,timeout=60000){
  const deadline=Date.now()+timeout;
  do{const ok=test();if(ok)return ok;await wait(180);}while(Date.now()<deadline);
  throw Error(description+' / '+$('#studio-voice-status')?.textContent+' / '+$('#studio-audio-status')?.textContent);
}
function choose(s,val,event='change'){
  const f=$(s);f.value=val;
  if(f.value!==val)throw Error('Missing '+val);
  f.dispatchEvent(new Event(event,{bubbles:true}));
}
choose('#quick-language','ro');
choose('#reader-edition','ronbl');
await until(()=>$('#reader-edition-label').textContent.includes('Liberă'),'Romanian edition');
const start=performance.now(),id='ro_RO-mihai-medium';
$('#reader-voice-center').click();
await until(()=>$('#studio-voices-dialog').open,'Voice Center');
choose('#studio-voice-filter','Romania','input');
await until(()=>$('[data-voice="'+id+'"] button:enabled'),'Mihai by Romania');
const country=[...document.querySelectorAll('#studio-voice-list article')].map(e=>e.dataset.voice);
if(!country.includes('ro_RO-raluca-high')||country.some(v=>v==='de_DE-thorsten-medium'))throw Error('Country filter');
const countryMs=Math.round(performance.now()-start);
if($('#studio-voice-sort').value!=='installed'||$('#studio-voice-sort').options.length!==10)
  throw Error('Sort controls failed to load');
choose('#studio-voice-quality','medium');
if(!$('[data-voice="'+id+'"]')||$('[data-voice="ro_RO-raluca-high"]'))throw Error('Quality filter');
choose('#studio-voice-quality','');
choose('#studio-voice-sort','reverse');
choose('#studio-voice-sort','installed');
choose('#studio-voice-filter','Mihai','input');
if(document.querySelectorAll('#studio-voice-list article').length!==1)throw Error('Mihai filter');
const install=$('[data-voice-install="'+id+'"]'),progress=[];
if(install){
  install.click();
  const status=$('#studio-voice-progress');
  await until(()=>{
    if(status.value&&status.value!==progress.at(-1))progress.push(status.value);
    if(status.hidden&&$('#studio-voice-status').textContent&&!$('#studio-voice-import').disabled&&!document.querySelector('[data-voice-default="'+id+'"]'))
      throw Error('install '+$('#studio-voice-status').textContent);
    return $('[data-voice-default="'+id+'"]:enabled');
  },'verified installation',360000);
}
$('[data-voice-default="'+id+'"]').click();
const fav=$('[data-voice-favorite="'+id+'"]');if(fav.getAttribute('aria-pressed')!=='true')fav.click();
const saved=JSON.parse(localStorage.getItem('free-bible-reader.audio.v1'));
if(saved.byLanguage.ro.voice!==id)throw Error('Voice not saved');
$('[data-voice-preview="'+id+'"]').click();
await until(()=>!$('#studio-audio-progress').hidden&&$('#studio-audio-progress').value>0,'sample playback');
const position=$('#studio-audio-progress').value;
const engine=$('#studio-audio-status').textContent;$('#studio-voice-preview-stop').click();
await wait(400);
const catalog=await (await fetch('/api/studio/voices')).json();
const mihai=catalog.voices.find(v=>v.id===id);
if(!mihai.installed||!mihai.runtime_tested||!mihai.storage_bytes)throw Error(JSON.stringify(mihai));
return {country,countryMs,progress:progress.length,downloaded:progress.at(-1),checked:mihai.last_verified,
  bytes:mihai.storage_bytes,voice:saved.byLanguage.ro,favorites:saved.favorites,position,engine,detected:catalog.voices.length};
