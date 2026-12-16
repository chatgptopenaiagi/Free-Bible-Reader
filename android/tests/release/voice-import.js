// On a disposable emulator, choose the approved files in the system document picker.
const id='en_US-joe-medium';
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,description,timeout=60000){
  const deadline=Date.now()+timeout;
  do{const ok=test();if(ok)return ok;await wait(160);}while(Date.now()<deadline);
  throw Error(description+' / '+$('#studio-voice-status')?.textContent+' / '+$('#studio-audio-status')?.textContent);
}
$('#reader-voice-center').click();
await until(()=>$('#studio-voices-dialog').open,'Voice Center');
const query=$('#studio-voice-filter');
query.value=id;query.dispatchEvent(new Event('input',{bubbles:true}));
const before=await until(()=>$('[data-voice="'+id+'"] button:enabled'),'Joe');
await until(()=>!$('#studio-voice-import').disabled,'Ready');
$('#studio-voice-import').click();
await until(()=>$('#studio-voice-import').disabled,'Began picker');
await until(()=>!$('#studio-voice-import').disabled,'Picker completed',360000);
const info=(await (await fetch('/api/studio/voices')).json()).voices.find(v=>v.id===id);
if(!info?.installed||!info.runtime_tested||!info.storage_bytes)throw Error('Import '+$('#studio-voice-status')?.textContent);
$('[data-voice-preview="'+id+'"]').click();
await until(()=>!$('#studio-audio-progress').hidden&&$('#studio-audio-progress').value>0,'sample playback');
const position=$('#studio-audio-progress').value;
const engine=$('#studio-audio-status').textContent;$('#studio-voice-preview-stop').click();
if(!engine.includes('Joe'))throw Error('Wrong narrator '+engine);
return {id,bytes:info.storage_bytes,verified:info.last_verified,position,engine,message:$('#studio-voice-status').textContent};
