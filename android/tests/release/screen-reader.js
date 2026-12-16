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
choose('reader-book','John');
await until(()=>$('.scripture-verse[data-reference^="John."]'));
choose('reader-chapter','3');
await until(()=>$('.scripture-verse[data-reference="John.3.1"]'));
window.scrollTo(0,0);await wait(700);
return {viewport:[innerWidth,innerHeight],edition:$('#reader-edition').value,book:$('#reader-book').value,chapter:$('#reader-chapter').value};
