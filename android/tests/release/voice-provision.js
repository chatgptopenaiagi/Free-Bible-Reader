const request=async(path,body)=>{const response=await fetch('/api/studio/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const value=await response.json();if(!response.ok)throw Error(JSON.stringify(value));return value;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJob=id=>request('job?id='+id);
const finish=async task=>{while(['RUNNING','QUEUED'].includes(task.state)){await sleep(250);task=await getJob(task.id);}return task;};
const de='de_DE-thorsten-medium',ro='ro_RO-mihai-medium';
const task=await request('voice/install',{voice:de});let value=task;
while(['RUNNING','QUEUED'].includes(value.state)&&!(value.progress?.downloaded_bytes>1000000)){await sleep(150);value=await getJob(task.id);}
let paused=0;
if(value.state==='RUNNING'){await request('job/cancel',{id:task.id});await finish(task);paused=(await request('voices')).voices.find(v=>v.id===de).partial_bytes;if(!paused)throw Error('Pause discarded data');}
const output={paused};
for(const voice of [de,ro]){for(const op of ['install','verify']){const result=await finish(await request('voice/'+op,{voice}));if(result.state!=='COMPLETE')throw Error(op+' '+JSON.stringify(result));output[voice+op]=result.result;}}
return output;
