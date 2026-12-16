// Paired with tools/android_transport.py, which controls only a disposable emulator.
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,label,timeout=40000) {
  const end=Date.now()+timeout;
  do{if(test())return;await wait(180);}while(Date.now()<end);
  throw Error(label+' '+$('#studio-audio-status').textContent);
}
function choose(s,val,event='change'){
  const f=$(s);f.value=val;if(f.value!==val)throw Error('Missing '+val);
  f.dispatchEvent(new Event(event,{bubbles:true}));
}
choose('#quick-language','ro');choose('#reader-edition','ronbl');
await until(()=>$('#reader-edition-label').textContent.includes('Liberă'),'edition');
const events=[],commands=[],layout=[],visibility=[],started=Date.now();let stopped=false,memory=0;
const clock=()=>Math.round(Date.now()-started);
const dimensions=()=>layout.push([clock(),innerWidth,innerHeight]);
dimensions();window.addEventListener('resize',dimensions);
document.addEventListener('visibilitychange',()=>visibility.push([clock(),document.visibilityState]));
document.addEventListener('fbr-low-memory',()=>memory++);
document.addEventListener('fbr-transport',e=>commands.push([clock(),e.detail]));
document.addEventListener('reader:narration',e=>{
  const d=e.detail,position=$('#studio-audio-progress').value;
  if(d.results){
    const value=[clock(),d.index,d.state,document.visibilityState,position];
    if(events.at(-1)?.slice(1,4).join('/')!==value.slice(1,4).join('/'))events.push(value);
    else events.at(-1)[4]=Math.max(events.at(-1)[4],position);
  }else if(!d.active&&events.length)stopped=true;
});
choose('#reader-bible-query','"Imparatia lui Dumnezeu"','input');$('#reader-open-search').click();
await until(()=>$('.search-result mark'),'phrase');
$('#studio-search-listen-all').click();
await until(()=>events.some(e=>e[2]==='playing'),'play');
await until(()=>stopped,'stop',120000);
return {visibility,layout,events,commands,memory,stopped};
