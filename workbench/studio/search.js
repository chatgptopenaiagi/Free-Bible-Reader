/** Full-screen Scripture Search. Paging and narration always use the submitted query. */
import {canonicalSpeechLanguage,localName} from './voice-catalog.js';
import {resultCard,combine,displayReference,spokenReference} from './search-results.js';
import {checkbox,concordance,describeScope,historyTools,indexingTools,section} from './search-tools.js';

const pageSize=25;
const key=s=>'search.'+s;
const modes=['auto','words','phrase','prefix','partial','boolean','reference','proximity','across','fuzzy'];
const ranges=['chapter_from','chapter_to','verse_from','verse_to'];
const scopes=['entire','verse','chapter','book','books','bookmarks','highlights'];

// Make a sentence from the reader bar one visible phrase by default.
// Keep references, operators, quoted expressions and two-word searches automatic.
export function readerSearchMode(value) {
  const s=value.trim();
  return /^[\p{L}\p{M}]+(?: +[\p{L}\p{M}]+){2,}$/u.test(s)&&!/\b(?:AND|OR|NOT)\b/.test(s)?'phrase':'auto';
}

export function createAdvancedSearch(c,{reader,onSave,onExport,onCompare,onAnnotate,getAudio}={}){
  const {node,text,button,t,field,dialog,request,options,waitJob}=c;
  const panel=dialog('search.title',{id:'studio-search-dialog',wide:true});
  const selected=new Map(),catalogs=new Map();
  let snapshot=null,result=null,catalog=null,active=null,selectedIndex=-1,bookRequest=0,position=0;
  let editionNames=new Map(),bookNames=new Map(),narrating=false,pinnedScope=null;
  const name=id=>editionNames.get(id)||id;
  const bookName=id=>bookNames.get(id)||id;
  const fields={};
  function formField(k,type='select',max=200){
    const f=field(key(k),type);f.input.id='studio-search-'+k;f.label.htmlFor=f.input.id;
    if(type==='search'){f.input.maxLength=max;f.input.autocomplete='off';}
    if(type==='number')Object.assign(f.input,{min:0,max,step:1});
    fields[k]=f;return f;
  }
  const query=formField('query','search'),mode=formField('mode'),edition=formField('edition'),spelling=formField('diacritics');
  const more=section(c,'filters','filters'),where=formField('where'),testament=formField('scope'),lang=formField('language');
  const within=formField('within','search'),distance=formField('distance','number',100);
  const historical=checkbox(c,'historical','historical'),caseSensitive=checkbox(c,'case','case'),whole=checkbox(c,'whole','whole');
  const privacy=checkbox(c,'private','private',localStorage.getItem('free-bible-reader.private-search')==='on');
  privacy.input.addEventListener('change',()=>localStorage.setItem('free-bible-reader.private-search',privacy.input.checked?'on':'off'));
  const checkGroups={};
  for(const k of ['books','chosen']){
    const group=node('fieldset',null,'search-checks'),items=node('div');
    group.id='studio-search-'+k;group.append(text('legend',key(k)),items);checkGroups[k]={group,items};
  }
  const picked=k=>[...checkGroups[k].items.querySelectorAll('input:checked')].map(o=>o.value);
  function checks(key,entries,selectedIds){
    const group=checkGroups[key];group.items.replaceChildren();
    for(const [id,title] of entries){
      const label=node('label',null,'fbr-check'),input=node('input');input.type='checkbox';input.value=id;
      input.checked=selectedIds.includes(id);label.append(input,node('span',title));group.items.append(label);
    }
  }
  const top=node('div',null,'search-query');
  const search=button('search.search',()=>run(),'fbr-accent');search.id='studio-search-submit';
  const cancel=button('search.cancel',()=>active?.abort());cancel.disabled=true;
  const warning=text('p','search.selectionShortened','studio-warning');warning.hidden=true;
  const status=node('p',null,'search-message');status.setAttribute('role','status');
  const say=message=>{status.textContent=message;};
  const primary=node('div',null,'fbr-fields search-primary'),extra=node('div',null,'fbr-fields');
  top.append(query.label,search,cancel);
  primary.append(edition.label,mode.label,spelling.label,distance.label);
  extra.append(where.label,testament.label,lang.label,within.label,...ranges.map(k=>formField(k,'number',99999).label));
  const switches=node('div',null,'studio-actions');
  switches.append(historical.label,caseSensitive.label,whole.label,button('search.clear',()=>fill({query:query.input.value})));
  more.append(extra,switches,checkGroups.books.group);
  const examples=section(c,'examples');examples.append(text('p','search.help'));
  const previous=button('search.previous',()=>page(result.offset-pageSize));
  const next=button('search.next',()=>page(result.offset+pageSize));
  const previousResult=button('search.previousResult',()=>step(-1)),nextResult=button('search.nextResult',()=>step(1));
  const saveSelected=button('search.saveSelected',()=>onSave(combine([...selected.values()],snapshot)));
  const exportSelected=button('search.exportSelected',()=>onExport(combine([...selected.values()],snapshot)));
  const actions=node('div',null,'studio-actions search-bulk'),pager=node('div',null,'studio-actions search-pages');
  const pageNumber=node('span');
  const history=historyTools(c,{restore:data=>open({savedSearch:data}),read,status,privacy});
  const index=indexingTools(c,{edition:editionScope,name});
  const tools=node('div',null,'search-extra-tools');tools.append(history.panel,index,examples);
  const saveActions=node('div',null,'studio-actions search-save');saveActions.append(privacy.label,history.save);
  const stats=node('div',null,'search-statistics'),results=node('div',null,'search-results');
  results.id='studio-search-results';results.setAttribute('aria-label',t('search.results'));
  const spoken=checkbox(c,'spoken','spoken'),skip=checkbox(c,'skip','skip');
  const narration=section(c,'narration','narration');
  const playAll=button('search.listenAll',()=>listen(0,false),'fbr-accent');playAll.id='studio-search-listen-all';
  const pause=button('audio.pause',()=>getAudio().pause()),resume=button('audio.resume',()=>getAudio().resume());
  const stop=button('audio.stop',()=>getAudio().stop()),back=button('audio.previous',()=>getAudio().previous());
  const forward=button('audio.next',()=>getAudio().next()),playStatus=node('span',null,'search-audio-state');
  const voiceHelp=button('audio.voices',()=>getAudio().openVoices());voiceHelp.hidden=true;
  const transport=node('div',null,'studio-actions search-transport');transport.hidden=true;
  playStatus.setAttribute('role','status');
  transport.append(back,pause,resume,stop,forward,playStatus,voiceHelp);
  const listenSettings=node('div',null,'studio-actions');
  listenSettings.append(spoken.label,skip.label,button('audio.playback',()=>getAudio().openPlayback()),
    button('audio.voices',()=>getAudio().openVoices()));
  narration.append(listenSettings);
  const resultActions=node('div',null,'search-listen');
  resultActions.append(playAll,narration);
  const pageTools=node('div',null,'search-page-tools');
  pager.append(previousResult,nextResult,pageNumber,previous,next);
  actions.append(saveSelected,exportSelected);
  pageTools.append(pager,actions);
  const narrowLayout=window.matchMedia('(max-width:760px)');
  const pageLinks=node('div',null,'studio-actions search-bottom-pages');
  function layoutPages(){
    if(narrowLayout.matches){
      pageLinks.append(previous,next);
      panel.body.append(pageLinks);
    }else{
      pager.append(previous,next);pageLinks.remove();
    }
  }
  const wrap=node('div',null,'search-control-row');
  wrap.append(more,saveActions);
  const title=text('h3','search.results','search-result-title');
  panel.body.append(top,warning,primary,checkGroups.chosen.group,wrap,tools,status,title,resultActions,
    transport,stats,pageTools,results);
  layoutPages();
  narrowLayout.addEventListener('change',()=>{
    layoutPages();if(result)render(result,selectedIndex,false);
  });
  panel.element.classList.add('search-workspace');
  const returnButton=button('search.back',restore);returnButton.id='reader-return-to-results';returnButton.hidden=true;
  function choices(f,entries,selected){
    options(f.input,entries.map(k=>Array.isArray(k)?k:[k,t(key(k))]),selected);
  }
  function editionScope(){return edition.input.value==='chosen'?picked('chosen'):edition.input.value;}
  function controls(){
    distance.label.hidden=mode.input.value!=='proximity';
    checkGroups.chosen.group.hidden=edition.input.value!=='chosen';
    checkGroups.books.group.hidden=where.input.value!=='books';
  }
  function configure(){
    controls();loadBooks(picked('books')).catch(fail);
  }
  async function loadBooks(chosen=[]){
    const token=++bookRequest;
    const value=editionScope();
    const filter=lang.input.value,showBooks=where.input.value==='books';
    const ids=catalog.editions.filter(e=>(value==='all'||(Array.isArray(value)?value.includes(e.id):value===e.id))&&
      (!filter||e.language===filter)).map(e=>e.id);
    // Limit regular searches to the active catalogue. Enumerate many catalogues
    // only when the user asks for book or coverage filters.
    for(const choice of testament.input.options)choice.disabled=false;
    if(ids.length>1&&!more.open&&!showBooks)return;
    const books=new Map(),coverage=new Set();
    for(const id of ids){
      if(token!==bookRequest)return;
      if(!catalogs.has(id))catalogs.set(id,await request('/api/reader/catalog?edition='+encodeURIComponent(id)));
      for(const b of catalogs.get(id).books){
        const section=b.testament||'other';
        coverage.add(section);
        if(testament.input.value!=='all'&&testament.input.value!==section)continue;
        if(!books.has(b.id))books.set(b.id,b.name);
      }
    }
    if(token!==bookRequest)return;
    for(const [id,name] of books)if(!bookNames.has(id))bookNames.set(id,name);
    // Preserve a saved selection even if a translation was removed or its
    // coverage changed. An impossible filter should never expand a search.
    for(const choice of testament.input.options){
      choice.disabled=choice.value!=='all'&&!coverage.has(choice.value)&&!choice.selected;
    }
    if(showBooks)checks('books',books,chosen);
  }
  function fail(error){
    const code=error?.message||error?.code;
    const k=({INVALID_BOOLEAN_QUERY:'invalidBoolean',BOOLEAN_NESTING_LIMIT:'invalidBoolean',INVALID_REFERENCE:'referenceHelp',
      INVALID_REFERENCE_RANGE:'invalidRange',INVALID_SEARCH_RANGE:'invalidRange',INVALID_DISTANCE:'proximityHelp',
      PROXIMITY_NEEDS_WORDS:'proximityHelp',FUZZY_ONE_WORD:'fuzzyHelp',UNSUPPORTED_EDITION:'unavailableEdition'})[code]||'invalid';
    say(t(key(error?.name==='AbortError'?'cancelled':k)));
  }
  async function fill(data={}){
    const position=reader.getPosition()||{},value=data.edition||position.edition||catalog.selected_edition;
    const choice=Array.isArray(value)?'chosen':value;
    pinnedScope=data.current?.book?{...data.current}:null;
    const entries=[...editionNames];
    choices(edition,[[ 'all',t(key('allEditions')) ],['chosen',t(key('chosen'))],...entries],choice);
    if(!edition.input.value||Array.isArray(value)&&value.some(id=>!editionNames.has(id))){
      // Do not silently search a different edition when a saved source is absent.
      say(t(key('unavailableEdition')));edition.input.value='';
    }
    checks('chosen',entries,Array.isArray(value)?value:[]);
    const queryText=String(data.query||'');
    query.input.value=Array.from(queryText).slice(0,200).join('');warning.hidden=queryText.length<=200;
    query.input.placeholder=t(key('placeholder'));
    choices(mode,modes,modes.includes(data.mode)?data.mode:'auto');
    choices(spelling,['folded','exact'],data.diacritics==='exact'?'exact':'folded');
    choices(testament,[['all',t(key('allTestaments'))],['OT',t(key('oldTestament'))],['NT',t(key('newTestament'))],
      ['DC',t(key('deuterocanon'))],['other',t(key('other'))]],data.testament||'all');
    choices(where,scopes,data.where||data.marks||(data.books?.length?'books':'entire'));
    const languages=[...new Set(catalog.editions.map(e=>e.language))];
    choices(lang,[['',t(key('languages'))],...languages.map(v=>[v,localName(canonicalSpeechLanguage(v),'language',c.language())])],data.language||'');
    distance.input.value=data.distance??5;within.input.value=data.within||'';
    for(const k of ranges)fields[k].input.value=data[k]??'';
    historical.input.checked=!!data.historical;caseSensitive.input.checked=!!data.case_sensitive;whole.input.checked=!!data.whole;
    history.setCollection(data.collection);
    more.open=!!(where.input.value!=='entire'||lang.input.value||testament.input.value!=='all'||data.historical||
      data.case_sensitive||data.whole||data.within||ranges.some(k=>data[k]!=null));
    history.panel.open=false;index.open=false;examples.open=false;
    checks('books',[],[]);controls();await loadBooks(data.books||[]);
  }
  function read(){
    const value={query:query.input.value.trim(),edition:editionScope(),mode:mode.input.value,diacritics:spelling.input.value,
      testament:testament.input.value,where:where.input.value,case_sensitive:caseSensitive.input.checked,
      historical:historical.input.checked,whole:whole.input.checked};
    if(!value.query){say(t(key('queryRequired')));query.input.focus();return;}
    if(!value.edition?.length){say(t(key('choose')));return;}
    if(lang.input.value)value.language=lang.input.value;
    if(value.mode==='proximity')value.distance=Number(distance.input.value);
    if(within.input.value.trim())value.within=within.input.value.trim();
    if(value.where==='books'){
      value.books=picked('books');if(!value.books.length){say(t(key('choose')));return;}
    }
    if(['bookmarks','highlights'].includes(value.where))value.marks=value.where;
    if(['book','chapter','verse'].includes(value.where)){
      const p=pinnedScope||reader.getPosition();
      if(!p?.book){say(t(key('choose')));return;}
      value.current={book:p.book};
      if(value.where!=='book')value.current.chapter=p.chapter;
      if(value.where==='verse'){
        value.current.verse=p.selectedVerse??p.verse??reader.getCurrent()?.verses?.[0]?.number;
        if(value.current.verse==null){say(t(key('choose')));return;}
      }
    }
    for(const k of ranges)if(fields[k].input.value!=='')value[k]=Number(fields[k].input.value);
    return value;
  }
  function updateSelection(){
    actions.hidden=!selected.size;
    saveSelected.disabled=!onSave||!selected.size;
    exportSelected.disabled=!onExport||!selected.size||[...selected.values()].some(r=>!r.export_allowed);
  }
  function update(){
    const busy=!!active,have=!!result?.results.length;
    previous.disabled=!have||busy||result.offset===0;
    next.disabled=!have||busy||result.offset+result.limit>=result.total;
    previousResult.disabled=!have||busy||selectedIndex<=0;nextResult.disabled=!have||busy||selectedIndex>=result.total-1;
    search.disabled=busy;cancel.disabled=!busy;cancel.hidden=!busy;
    playAll.disabled=busy||!have;title.hidden=resultActions.hidden=pageTools.hidden=!have;
    pageLinks.hidden=!have||result.total<=result.limit;
    pageNumber.textContent=have?(selectedIndex+1)+' / '+result.total:'';
    returnButton.hidden=!result||panel.element.open;
    updateSelection();
  }
  function select(index,scroll=true){
    if(!result||index<result.offset||index>=result.offset+result.results.length)return;
    selectedIndex=index;
    for(const card of results.children){
      const hit=card.dataset.result===String(index);card.classList.toggle('is-current',hit);
      card.classList.toggle('narrating',hit&&narrating);
      if(hit){card.setAttribute('aria-current','true');if(scroll&&panel.element.open)card.scrollIntoView({block:'center'});}
      else card.removeAttribute('aria-current');
    }
    update();
  }
  function revealResults(){
    const body=panel.body;
    // The pinned query and software keyboard change the usable area. Put the
    // summary immediately below the real query height, including large fonts.
    const inset=getComputedStyle(top).position==='sticky'?top.offsetHeight:0;
    body.scrollTop+=status.getBoundingClientRect().top-body.getBoundingClientRect().top-inset-8;
  }
  function render(value,index,scroll){
    result=value;
    say(t(key(value.total_exact?'count':'partialCount'),{total:value.total,query:snapshot.query}));
    const labels={name,bookName},coverage=describeScope(c,snapshot,value,labels);
    const {totals,report}=concordance(c,value,labels);
    if(value.mode==='phrase'&&readerSearchMode(snapshot.query)==='phrase'){
      const allWords=button('search.tryWords',()=>{
        mode.input.value='words';controls();return run();
      });
      coverage.summary.append(document.createTextNode(' '),allWords);
    }
    if(narrowLayout.matches){
      // Keep listening and the text together on a phone. Full statistics and
      // the list of included books remain accessible in the named disclosure.
      const information=section(c,'breakdown','breakdown');
      information.append(coverage.summary,totals,report,coverage.scope);
      stats.replaceChildren(coverage.title,information);
    }else stats.replaceChildren(coverage.title,coverage.summary,totals,report,coverage.scope);
    if(!value.results.length)results.replaceChildren(text('p',key('noResults')));
    else results.replaceChildren(...value.results.map((r,i)=>resultCard(c,r,value.offset+i,{
      navigate,listen,selected,updateSelection,select,fail,say,save:onSave,export:onExport,annotate:onAnnotate
    })));
    select(index,false);update();
    if(scroll&&panel.element.open)revealResults();
  }
  async function page(index,scroll=true){
    if(!snapshot||active||index<0||result&&index>=result.total)return;
    active=new AbortController();const own=active;update();say(t(key('searching')));
    try{
      // Keep the job ID even if the user cancels during the submit round-trip.
      const offset=Math.floor(index/pageSize)*pageSize;
      const initial=await request('search',{...snapshot,limit:pageSize,offset});
      const value=await waitJob(initial,{signal:own.signal,onProgress:p=>{
        if(p.edition)say(t(key('searching'))+' '+name(p.edition)+' · '+(p.matches||0));
      }});
      if(active!==own||own.signal.aborted)return;
      render(value,index,scroll);
      return value;
    }catch(error){if(active===own)fail(error);}
    finally{if(active===own){active=null;update();}}
  }
  function clear(){
    active?.abort();active=null;if(getAudio()?.getState().results)getAudio().stop();
    selected.clear();selectedIndex=-1;result=null;snapshot=null;
    stats.replaceChildren();results.replaceChildren();say('');update();
  }
  async function run(){
    const draft=read();if(!draft)return;
    clear();snapshot=draft;
    const track=!privacy.input.checked;
    const found=await page(0,false);
    if(found&&track)history.record(draft).catch(()=>c.notify(t(key('historyFailed')),true));
    if(found&&panel.element.open){
      more.open=history.panel.open=index.open=examples.open=false;
      if(found.results.length)revealResults();else panel.body.scrollTop=0;
    }
  }
  async function navigate(row,action='verse'){
    position=panel.body.scrollTop;
    panel.close();
    if(action==='compare'){await onCompare(combine([row]));return;}
    const v=action==='chapter'?null:row.verse;
    await reader.open({edition:row.edition,book:row.book,chapter:row.chapter,verse:v,selectedVerse:v});
  }
  function restore(focusQuery=false){
    if(!result)return open();
    if(!panel.element.open)panel.open();
    if(focusQuery===true){
      panel.body.scrollTop=0;query.input.focus();query.input.select();
    }else{
      panel.body.scrollTop=position;
      results.querySelector('[aria-current=true]')?.focus({preventScroll:true});
    }
    update();
  }
  async function step(direction){
    if(!result||active)return;
    const index=selectedIndex+direction;if(index<0||index>=result.total)return;
    if(!panel.element.open)restore();
    if(index<result.offset||index>=result.offset+result.results.length)await page(index,false);
    select(index);
  }
  async function listen(start,single,repeat=false){
    if(!result||active)return;
    const snapshotId=snapshot,total=result.total;
    const references=spoken.input.checked;
    return getAudio().playResults({start,total,single,repeat,skip:!single&&skip.input.checked,
      async getItem(index){
        if(snapshotId!==snapshot)return null;
        if(index<result.offset||index>=result.offset+result.results.length)await page(index,false);
        if(snapshotId!==snapshot||!result)return null;
        const row=result.results[index-result.offset];
        if(!row)return null;
        select(index);
        return {text:row.text,language:row.language,edition_id:row.edition,book:row.book,chapter:row.chapter,verse:row.verse,
          restricted:row.export_allowed!==true,reference:displayReference(row),spokenReference:references?spokenReference(row):''};
      }});
  }
  document.addEventListener('reader:narration',event=>{
    const d=event.detail;narrating=d.results&&!d.finished&&d.state!=='error';
    transport.hidden=!d.results;playStatus.textContent=d.message+(d.skipped?' · '+t('audio.skipped',{count:d.skipped}):'');
    voiceHelp.hidden=d.state!=='error';
    pause.hidden=d.paused||d.finished;resume.hidden=!d.paused||d.finished;forward.disabled=d.finished;
    for(const el of results.querySelectorAll('.is-current,.narrating'))
      el.classList.toggle('narrating',narrating&&el.dataset.result===String(d.index));
  });
  async function open(chosen=null,{edition='current',mode='auto',execute=false}={}){
    const saved=chosen?.savedSearch||chosen?.dataSnapshot||(chosen?.type==='savedsearch'?chosen.data:null);
    clear();catalogs.clear();catalog=reader.getCatalog();
    if(!catalog)catalog=await request('/api/reader/catalog?edition=web');
    editionNames=new Map(catalog.editions.map(e=>[e.id,e.name]));
    bookNames=new Map(catalog.books.map(b=>[b.id,b.name]));
    const current=reader.getPosition()?.edition||catalog.selected_edition;
    catalogs.set(current,catalog);
    await fill(saved||{query:chosen?.text||'',edition:edition==='current'?current:edition,mode});
    if(!panel.element.open)panel.open();
    panel.body.scrollTop=0;query.input.focus();query.input.select();update();
    if(execute&&query.input.value.trim())await run();
  }
  panel.element.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel.close();}
  });
  // A closed dialog has no layout. Capture the anchor while it is visible.
  panel.body.addEventListener('scroll',()=>{if(panel.element.open)position=panel.body.scrollTop;},{passive:true});
  where.input.addEventListener('change',()=>{pinnedScope=null;});
  panel.onClose(()=>{if(active&&!narrating)active.abort();update();});
  query.input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();run();}});
  within.input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();run();}});
  mode.input.addEventListener('change',controls);
  for(const f of [where,edition,lang,testament])f.input.addEventListener('change',configure);
  more.addEventListener('toggle',()=>{if(more.open&&panel.element.open&&where.input.value!=='books')configure();});
  checkGroups.chosen.items.addEventListener('change',configure);
  document.addEventListener('studio-open-saved-search',event=>open({savedSearch:event.detail}).catch(c.notifyError));
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.metaKey||document.querySelector('dialog[open]:not(#studio-search-dialog)'))return;
    if(e.ctrlKey&&!e.shiftKey&&e.code==='KeyF'){
      e.preventDefault();if(panel.element.open){query.input.focus();query.input.select();}
      else if(result)restore(true);else open().catch(c.notifyError);
    }else if(!e.ctrlKey&&e.key==='F3'&&result){e.preventDefault();step(e.shiftKey?-1:1).catch(c.notifyError);}
  },true);
  c.subscribe(()=>{query.input.placeholder=t(key('placeholder'));results.setAttribute('aria-label',t('search.results'));});
  update();
  return {open,restore,step,returnButton,cancel(){active?.abort();},getLastResult:()=>result,
    getSelection:()=>combine(selected.size?[...selected.values()]:(result?.results||[]),snapshot)};
}
