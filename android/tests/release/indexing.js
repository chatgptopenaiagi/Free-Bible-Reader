// Build and verify user-removable indexes on a disposable Complete-edition test profile.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function request(path,body) {
  const res=await fetch('/api/studio/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  const value=await res.json();if(!res.ok)throw Error(path+' '+JSON.stringify(value));return value;
}
async function job(path,params){
  let task=await request(path,params);
  while(['QUEUED','RUNNING'].includes(task.state)){await wait(150);task=await request('job?id='+task.id);}
  if(task.state!=='COMPLETE')throw Error(path+' '+JSON.stringify(task.error));
  return task.result;
}
const index=(action,edition='all')=>job('search/index',{action,edition});
const before=await index('status'),ids=before.indexes.filter(v=>v.status!=='SCAN_ONLY').map(v=>v.edition);
if(ids.length!==21||before.indexes.find(v=>v.edition==='romcor'&&v.status!=='SCAN_ONLY'))throw Error(JSON.stringify(before));
const timings=[];
async function run(edition,query,mode='phrase') {
  const q=await job('search',{edition,query,mode,limit:10,diacritics:'folded'});
  if(!q.total_exact||!q.total)throw Error(JSON.stringify(q).slice(0,200));
  timings.push({edition:typeof edition==='string'?edition:edition.length,query:query,methods:[...new Set(Object.values(q.methods))],ms:q.elapsed_ms,
    scanned:q.scanned_rows,verses:q.stats.verses,occurrences:q.stats.occurrences,first:q.results[0].reference});
  return q.total;
}
await index('remove',ids);
const test=()=>run('ronbl','Imparatia lui Dumnezeu');
if(await test()!==64)throw Error('folded phrase scan');
await run(ids,'Dumnezeu','words');
const start=performance.now();
const built=await index('build',ids),durationMs=Math.round(performance.now()-start);
const checked=await index('verify',ids);
if(checked.indexes.some(v=>v.status!=='READY'))throw Error(JSON.stringify(checked));
if(await test()!==64)throw Error('folded phrase index');
for(let i=0;i<3;i++){await test();await run(ids,'Dumnezeu','words');}
const removed=await index('remove','ronbl');
if(removed.indexes[0].status!=='MISSING')throw Error('Remove');
if((await index('rebuild','ronbl')).indexes[0].status!=='READY')throw Error('Rebuild');
return {editions:ids.length,storage:built.bytes,fts:built.indexes.filter(v=>v.fts).length,
  rows:built.indexes.reduce((s,v)=>s+v.rows,0),durationMs,timings,removed:removed.indexes[0].status};
