// Run on an isolated test device with internet access. No model is embedded in the APK.
const request=async (path,body)=>{
  const response=await fetch('/api/studio/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  const value=await response.json();if(!response.ok)throw Error(path+' '+JSON.stringify(value));return value;
};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function job(path,params){
  let task=await request(path,params);
  while(['QUEUED','RUNNING'].includes(task.state)){await wait(250);task=await request('job?id='+task.id);}
  if(task.state!=='COMPLETE')throw Error(path+' '+JSON.stringify(task.error));
  return task.result;
}
const sample='La început Dumnezeu a făcut cerurile și pământul. Credința, nădejdea și dragostea. '+
  'Înțelepciunea este mai de preț decât argintul. Și lumina luminează în întuneric. '+
  'România, București, Dâmbovița, Bălteni și Viena. ă â î ș ț Ă Â Î Ș Ț ş ţ Ş Ţ.';
const models=(await request('voices')).voices.filter(v=>v.provider==='piper'&&v.id.startsWith('ro_RO-'));
const results=[];
for(const model of models){
  const voice=model.id;
  try {
    if(!model.installed)await job('voice/install',{voice,confirmed:true});
    await job('voice/verify',{voice,confirmed:true});
    const v=(await request('voices')).voices.find(v=>v.id===voice);
    if(!v.installed||!v.runtime_tested||!v.last_verified||!v.storage_bytes)throw Error('Missing receipt');
    const audio=await job('audio/narrate',{provider:'piper',voice,expected_language:'ro',speech_mode:'selected',text:sample,speed:1.75,volume:0.6});
    if(!audio.nonzero_audio_samples||!audio.narration_completed||audio.voice!==voice)throw Error('Playback not completed');
    results.push({voice,verified:v.last_verified,size:v.storage_bytes,sha256:audio.sha256,nonzero:audio.nonzero_audio_samples,duration:audio.duration_seconds});
  }catch(e){results.push({voice,error:String(e)});}
}
if(results.length!==8||results.some(r=>r.error))throw Error(JSON.stringify(results));
return results;
