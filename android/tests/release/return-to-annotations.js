// Verify saved mark badges after deliberate navigation in the screenshot tests.
const el=id=>document.getElementById(id);
const read=()=>JSON.parse(localStorage.getItem('free-bible-reader.position.v1'));
const start=read();
const wait=async f=>{
  const end=Date.now()+25000;
  while(Date.now()<end){if(f())return;await new Promise(r=>setTimeout(r,150));}
  throw Error('Could not restore a saved German annotation');
};
function choose(id,value){
  el(id).value=value;el(id).dispatchEvent(new Event('change',{bubbles:true}));
}
choose('reader-edition','deu1912');
await wait(()=>el('reader-edition-label').textContent.includes('Luther'));
choose('reader-book','Ps');
await wait(()=>!!document.querySelector('#reader-chapter option[value="118"]'));
choose('reader-chapter','118');
const selector='.scripture-verse[data-reference="Ps.118.1"]';
await wait(()=>document.querySelectorAll(selector+' .studio-annotation-badge').length>=2);
const marks=Array.from(document.querySelectorAll(selector+' .studio-annotation-badge'),m=>m.title||m.textContent);
await wait(()=>read().edition==='deu1912'&&read().book==='Ps'&&String(read().chapter)==='118');
return {start,restored:read(),marks};
