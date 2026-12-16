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
choose('reader-bible-query','Imparatia lui Dumnezeu','input');
$('#reader-open-search').click();
await until(()=>$('.search-result mark'));
await wait(850);
const top=$('.search-result mark').textContent;
if(!top.includes('Împărăția lui Dumnezeu'))throw Error(top);
return {viewport:[innerWidth,innerHeight],top,counts:$('.search-totals').textContent};
