const ref='.scripture-verse[data-reference="Ps.118.1"]';
const stop=Date.now()+15000; let marks=[];
while(Date.now()<stop){marks=[...document.querySelectorAll(ref+' .studio-annotation-badge')].map(e=>e.getAttribute('title')||e.textContent);if(marks.length>=2)break;await new Promise(r=>setTimeout(r,150));}
const position=JSON.parse(localStorage.getItem('free-bible-reader.position.v1'));
if(position.edition!=='deu1912'||position.book!=='Ps'||String(position.chapter)!=='118'||String(position.selectedVerse)!=='1'||marks.length<2)throw Error(JSON.stringify({position,marks}));
return {edition:position.edition,ref:'Ps.118.1',marks};
