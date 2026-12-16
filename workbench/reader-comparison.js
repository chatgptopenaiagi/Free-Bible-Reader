import {createDialogController} from '../ui-core/components/dialog.js';
export function parseVerseCoordinate(reference){const match=/^([1-4]?[A-Za-z]+)\.(\d+)\.(\d+)$/.exec(reference||'');if(!match)return null;const chapter=Number(match[2]),verse=Number(match[3]);return Number.isInteger(chapter)&&chapter>0&&chapter<=1000&&Number.isInteger(verse)&&verse>0&&verse<=1000?{book:match[1],chapter,verse,reference}:null;}
export function comparisonOutcome(data,coordinate){const verse=data?.verses?.find(v=>v.number===coordinate.verse);return verse?{kind:'text',text:verse.text}: {kind:'unavailable'};}
export function createReaderComparison({translator:t,api,getSelection,getEditions,getCurrent=()=>null}){
  const button=document.getElementById('compare-verse'),dialog=document.getElementById('reader-comparison');
  if(!button||!dialog)return{open:async()=>{}};
  const modal=createDialogController(dialog),content=document.getElementById('reader-comparison-content'),title=document.getElementById('reader-comparison-title');
  let coordinate, token=0, opener, chosen=null;
  const node=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
  async function columns(host){
    const generation=++token;host.replaceChildren();
    await Promise.all(getEditions().filter(e=>chosen.has(e.id)).map(async edition=>{
      const card=node('article',null,'comparison-edition'),body=node('p',t.t('common.loading'),'scripture');
      if(edition.metadata?.export_allowed===false)card.dataset.restricted='true';
      card.append(node('h3',edition.name),body);host.append(card);
      try{
        const query=new URLSearchParams({edition:edition.id,book:coordinate.book,chapter:coordinate.chapter});
        const catalog=await api('/api/reader/catalog?edition='+encodeURIComponent(edition.id));
        const book=catalog.books.find(b=>b.id===coordinate.book);
        let result={kind:'unavailable'};
        if(book?.chapter_labels?.some(c=>String(c)===String(coordinate.chapter))){
          const data=await api('/api/reader/chapter?'+query);
          result=coordinate.verse==null?{kind:'text',text:data.verses.map(v=>v.label+'  '+v.text).join('\n\n')}:comparisonOutcome(data,coordinate);
        }
        if(token!==generation)return;
        body.dir='auto';body.textContent=result.kind==='text'?result.text:t.t('reader.comparisonUnavailable',{reference:coordinate.reference,edition:edition.name});
        if(result.kind==='text')body.dataset.sourceData='';
      }catch{if(token===generation)body.textContent=t.t('reader.comparisonError',{edition:edition.name});}
    }));
  }
  async function open(chapterMode=false){
    const current=getCurrent(),verse=getSelection();if(!current||(!chapterMode&&!verse))return;
    coordinate={book:current.book,chapter:current.chapter,verse:chapterMode?null:verse.number,reference:chapterMode?current.book+'.'+current.chapter:verse.reference};
    const editions=getEditions();
    chosen??=new Set([current.edition.id,...editions.filter(e=>e.id!==current.edition.id).slice(0,1).map(e=>e.id)]);
    chosen.add(current.edition.id);
    title.textContent=t.t('reader.comparisonTitle',{reference:coordinate.reference});
    const options=node('div',null,'comparison-options'),host=node('div',null,'parallel-columns');
    const details=node('details');details.append(node('summary',t.t('reader.edition')),options);
    for(const edition of editions){
      const label=node('label'),box=node('input');box.type='checkbox';box.value=edition.id;box.checked=chosen.has(edition.id);
      box.onchange=()=>{if(box.checked)chosen.add(edition.id);else chosen.delete(edition.id);columns(host);};
      label.append(box,document.createTextNode(edition.name));options.append(label);
    }
    content.replaceChildren(node('p',t.t('reader.comparisonNote'),'notice'),details,host);
    opener=document.activeElement;modal.open();await columns(host);
  }
  button.addEventListener('click',()=>open(false));document.addEventListener('compare-chapter',()=>open(true));
  document.getElementById('reader-comparison-close')?.addEventListener('click',()=>modal.close());
  dialog.addEventListener('close',()=>{token++;opener?.focus?.({preventScroll:true});});return{open,editions:()=>chosen ? getEditions().filter(e=>chosen.has(e.id)).map(e=>e.id) : null};
}
