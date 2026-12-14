const request = async (path, body) => {
 const res=await fetch('/api/studio/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
 const value=await res.json(); if(!res.ok)throw Error(path+' '+JSON.stringify(value)); return value;
};
const job=async (path, body)=>{
 let result=await request(path,body); while(['RUNNING','QUEUED'].includes(result.state)){await new Promise(r=>setTimeout(r,500));result=await request('job?id='+result.id);}
 if(result.state!=='COMPLETE') throw Error(path+' '+JSON.stringify(result));return result.result;
};
const rom=await job('reader/pack',{edition:'romcor'}); return {rom,voices:(await request('voices')).voices.filter(v=>v.provider==='piper')};
