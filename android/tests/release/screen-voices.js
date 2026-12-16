// Capture real controls after normal navigation with the approved Romanian edition.
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
function choose(id,value,event='change'){
  const el=$('#'+id);el.value=value;el.dispatchEvent(new Event(event,{bubbles:true}));
}
async function until(test){
  const end=Date.now()+45000;
  while(Date.now()<end){if(test())return;await wait(140);}
  throw Error('Expected the Romanian reader');
}
choose('quick-language','ro');choose('reader-edition','ronbl');
await until(()=>$('#reader-edition-label').textContent.includes('Liberă'));
$('#reader-voice-center').click();
await until(()=>$('#studio-voices-dialog').open);
choose('studio-voice-filter','Romania','input');
await until(()=>$('[data-voice="ro_RO-mihai-medium"] button:enabled'));
$('#studio-voice-filter').blur();
await wait(850);
const first=$('#studio-voice-list article').dataset.voice;
const saved=JSON.parse(localStorage.getItem('free-bible-reader.audio.v1')).byLanguage?.ro?.voice;
const sort=$('#studio-voice-sort').value;
if(sort!=='installed'||(saved==='ro_RO-mihai-medium'&&first!==saved))throw Error('Sort or default missing '+sort+' '+first);
return {first,saved,sort,viewport:[innerWidth,innerHeight],query:$('#studio-voice-filter').value,count:$('#studio-voice-list').childElementCount};
