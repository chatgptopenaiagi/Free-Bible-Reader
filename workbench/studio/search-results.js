import {localName,canonicalSpeechLanguage} from './voice-catalog.js';
import {checkbox,section} from './search-tools.js';

export function blocksFor(row){
  return (row.passages||[row]).map(r=>({
    edition_id:row.edition,edition_name:row.edition_name||row.edition,language:row.language||'und',
    book:r.book,chapter:r.chapter,verse_start:r.nativeVerseStart??r.verse,verse_end:r.nativeVerseEnd??r.verse,
    label:r.label??String(r.verse),reference:r.reference,text:r.text,selected_text:r.text,
    original_text:r.text,sourceTextSha256:r.text_sha256,start_utf16:0,end_utf16:r.text.length,
    license:row.license,origin:row.source,source_record_id:r.source_record_id
  }));
}
export function combine(rows,snapshot=null){
  const blocks=rows.flatMap(blocksFor);
  return {blocks,text:blocks.map(b=>b.text).join('\n'),selection_kind:'whole-search-results',
    search_snapshot:snapshot?structuredClone(snapshot):null,
    ...(blocks.length?{edition_id:blocks[0].edition_id,reference:blocks[0].reference}:{} )};
}
export function rowId(row){return [row.edition,row.local_row_id,row.end_reference].join('/');}
export function displayReference(row){
  return (row.book_name||row.book)+' '+row.chapter+':'+(row.label||row.verse);
}
export function spokenReference(row){
  const code=canonicalSpeechLanguage(row.language);
  const [chapter,verse]=({ro:['capitolul','versetul'],de:['Kapitel','Vers'],en:['chapter','verse'],
    fr:['chapitre','verset'],it:['capitolo','versetto'],es:['capítulo','versículo']})[code]||['',''];
  return [row.book_name||row.book,chapter,row.chapter,verse,String(row.label||row.verse).replace(/[-–]/g,' … ')].filter(Boolean).join(' ');
}
export function highlights(c,row){
  const p=c.node('p',null,'scripture studio-search-text');
  p.dir='auto';p.lang=canonicalSpeechLanguage(row.language);
  const approximate=new Set((row.approximate_ranges||[]).map(r=>r.join(':')));
  const ranges=[];
  for(const [a,b] of row.highlights||[]){
    const last=ranges.at(-1),near=approximate.has(a+':'+b);
    if(last&&a<last.end){last.end=Math.max(last.end,b);last.near||=near;}
    else ranges.push({start:a,end:b,near});
  }
  let pos=0;
  for(const {start,end,near} of ranges){
    const mark=c.node('mark',row.text.slice(start,end),near?'approximate':'');
    if(near)mark.title=c.t('search.approximate');
    p.append(document.createTextNode(row.text.slice(pos,start)),mark);pos=end;
  }
  p.append(document.createTextNode(row.text.slice(pos)));
  return p;
}
export function resultCard(c,row,index,host){
  const {node,button,t,text,request}=c;
  const card=node('article',null,'studio-card search-result');
  const label=displayReference(row),id=rowId(row),allowed=row.export_allowed===true;
  card.dataset.result=String(index);card.dataset.reference=row.reference;
  card.dataset.edition=row.edition;card.tabIndex=-1;
  if(!allowed)card.dataset.restricted='true';
  const heading=node('div',null,'search-result-heading');
  const check=checkbox(c,'selectResult','pick-'+index,host.selected.has(id));
  check.input.addEventListener('change',()=>{
    if(check.input.checked)host.selected.set(id,row);else host.selected.delete(id);host.updateSelection();
  });
  const title=node('h3',label);title.dir='auto';
  const sub=node('p',[row.edition_name||row.edition,localName(canonicalSpeechLanguage(row.language),'language',c.language()),
    row.occurrences>0&&t('search.occurrences')+' '+row.occurrences].filter(Boolean).join(' · '),'meta');
  heading.append(title,check.label);
  card.append(heading,sub,highlights(c,row));
  if(row.approximate)card.append(text('p','search.approximate','notice'));
  const actions=node('div',null,'studio-actions');
  const act=(key,fn,cls='')=>button('search.'+key,async()=>{
    try{host.select(index,false);await fn();}catch(e){host.fail(e);}
  },cls);
  const selection=()=>combine([row]);
  const context=node('div',null,'search-context');context.hidden=true;
  const contextButton=act('context',async()=>{
    context.hidden=!context.hidden;contextButton.setAttribute('aria-expanded',String(!context.hidden));
    if(context.hidden||context.childElementCount)return;
    const url=new URLSearchParams({edition:row.edition,book:row.book,chapter:row.chapter});
    const result=await request('/api/reader/chapter?'+url);
    const start=result.verses.findIndex(v=>v.reference===row.reference);
    if(start<0)throw Error(t('common.failed'));
    const end=start+(row.passages?.length||1);
    for(const v of result.verses.slice(Math.max(0,start-2),end+2)){
      const p=node('p',null,'scripture');
      p.lang=canonicalSpeechLanguage(row.language);p.dir='auto';
      p.append(node('bdi',v.label||v.number),document.createTextNode(' '+v.text));
      if((row.passages||[row]).some(r=>r.reference===v.reference))p.classList.add('context-match');
      context.append(p);
    }
  });
  contextButton.setAttribute('aria-expanded','false');
  actions.append(act('read',()=>host.navigate(row),'fbr-accent'),act('listen',()=>host.listen(index,true)),
    contextButton,act('bookmark',()=>host.annotate(selection(),'bookmarks')));
  const more=section(c,'more'),extras=node('div',null,'studio-actions');
  extras.append(act('readChapter',()=>host.navigate(row,'chapter')),act('compare',()=>host.navigate(row,'compare')),
    act('repeat',()=>host.listen(index,true,true)),act('highlight',()=>host.annotate(selection(),'highlights')),
    act('note',()=>host.annotate(selection(),'notes')),act('save',()=>host.save(selection())));
  const excerpt=row.text+'\n— '+label+' · '+row.edition_name;
  const copy=act('copy',async()=>{if(allowed){await navigator.clipboard.writeText(excerpt);host.say(t('core.copied'));}});
  const share=act('share',async()=>{
    if(!allowed)return;
    if(navigator.share){try{await navigator.share({text:excerpt});}catch(e){if(e.name!=='AbortError')throw e;}}
    else host.say(t('search.shareHelp'));
  });
  const download=act('export',()=>allowed&&host.export(selection()));
  for(const b of [copy,share,download])b.disabled=!allowed;
  extras.append(copy,share,download);more.append(extras);
  if(!allowed)more.append(text('p','search.restricted','notice'));
  if(!navigator.share)share.title=t('search.shareHelp');
  card.append(actions,context,more);
  return card;
}
