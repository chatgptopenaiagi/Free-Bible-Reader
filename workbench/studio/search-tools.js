/** Optional local research tools. They never need access to the voice service. */
const key=s=>'search.'+s;
export function section(c,name,id){
  const element=c.node('details',null,'fbr-details');element.append(c.text('summary',key(name)));
  if(id)element.id='studio-search-'+id;return element;
}
export function checkbox(c,name,id,initial=false){
  const f=c.field(key(name),'checkbox');f.label.classList.add('fbr-check');
  f.input.id='studio-search-'+id;f.label.htmlFor=f.input.id;f.input.checked=initial;return f;
}
export function historyTools(c,{restore,read,status,privacy}){
  const {node,button,field,options,text,t,request}=c;
  const panel=section(c,'history','history');
  const storage='free-bible-reader.search-history';
  const remember=checkbox(c,'remember','remember',localStorage.getItem(storage)!=='off');
  remember.input.addEventListener('change',()=>localStorage.setItem(storage,remember.input.checked?'on':'off'));
  const name=field(key('collection'));name.input.id='studio-search-collection';name.label.htmlFor=name.input.id;
  name.input.maxLength=80;
  const mode=field(key('history'),'select'),collection=field(key('collection'),'select');
  const body=node('div',null,'search-history-items');
  const actions=node('div',null,'studio-actions');
  const save=button(key('saveSearch'),async()=>{
    if(privacy.input.checked){status.textContent=t(key('privateHelp'));return;}
    const snapshot=read();if(!snapshot)return;
    const data={...snapshot,collection:name.input.value.trim()};
    await request('workspace/create',{type:'savedsearch',title:data.query,data});
    status.textContent=t(key('searchSaved'));mode.input.value='saved';
    if(panel.open)await reload();
  });
  const clear=button(key('clearHistory'),async()=>{
    if(!window.confirm(t(key('confirmClear'))))return;
    await request('search/clear-history',{confirmed:true});await reload();
  });
  function sync(){
    save.disabled=remember.input.disabled=privacy.input.checked;
    document.body.classList.toggle('private-search',privacy.input.checked);
  }
  privacy.input.addEventListener('change',sync);sync();
  let current=[],serial=0;
  async function change(item,patch){
    await request('workspace/update',{id:item.id,revision:item.revision,patch});await reload();
  }
  function show(){
    body.replaceChildren();
    const recent=mode.input.value==='recent';collection.label.hidden=recent;
    const list=current.filter(v=>recent?true:(!collection.input.value||v.data.collection===collection.input.value)
      &&(mode.input.value!=='favorite'||v.data.favorite));
    for(const item of list){
      const row=node('div',null,'studio-actions search-saved-item');
      const open=button('common.open',()=>restore(item.data));open.removeAttribute('data-studio-key');
      open.textContent=(item.data.favorite?'★ ':'')+(item.title||item.data.query);
      row.append(open,node('small',[item.data.collection,item.data.query!==item.title&&item.data.query,
        item.data.edition==='all'?t(key('allEditions')):item.data.edition].filter(Boolean).join(' · ')));
      if(!recent){
        row.append(button(key(item.data.favorite?'unstar':'star'),()=>change(item,{data:{...item.data,favorite:!item.data.favorite}})),
          button(key('rename'),()=>{
            const title=window.prompt(t(key('rename')),item.title);
            if(title?.trim())return change(item,{title:title.trim().slice(0,300)});
          }),button(key('collection'),()=>{
            const value=window.prompt(t(key('collection')),item.data.collection||'');
            if(value!==null)return change(item,{data:{...item.data,collection:value.trim().slice(0,80)}});
          }));
      }
      row.append(button('common.remove',async()=>{
        if(window.confirm(t('common.confirmRemove'))){await request('workspace/delete',{id:item.id,revision:item.revision});await reload();}
      }));
      body.append(row);
    }
    if(!list.length)body.append(text('p','search.noRecords'));
  }
  async function reload(){
    const token=++serial,recent=mode.input.value==='recent',items=[];
    let offset=0;
    do{
      const data=await request('workspace?type='+(recent?'history':'savedsearch')+'&limit=200&offset='+offset);
      if(token!==serial)return;
      items.push(...data.items.filter(i=>i.data?.query&&(!recent||i.data.kind==='search')));offset+=data.items.length;
      if(!data.items.length||offset>=data.total||recent&&items.length>=30)break;
    }while(true);
    current=recent?items.slice(0,30):items;
    const groups=[...new Set(current.map(i=>i.data.collection).filter(Boolean))].sort();
    options(collection.input,[['',t(key('allCollections'))],...groups.map(v=>[v,v])],
      groups.includes(collection.input.value)?collection.input.value:'');
    show();
  }
  function labels(){options(mode.input,['recent','saved','favorite'].map(v=>[v,t(key(v))]),mode.input.value||'recent');}
  labels();c.subscribe(labels);
  mode.input.addEventListener('change',()=>reload().catch(c.notifyError));collection.input.addEventListener('change',show);
  panel.addEventListener('toggle',()=>{if(panel.open)reload().catch(c.notifyError);});
  actions.append(remember.label,clear);
  const fields=node('div',null,'fbr-fields');fields.append(name.label,mode.label,collection.label);
  panel.append(text('p','search.privateHelp','notice'),actions,fields,body);
  return {panel,save,setCollection(value){name.input.value=value||'';},
    async record(snapshot){
      if(!remember.input.checked||privacy.input.checked)return;
      await request('workspace/create',{type:'history',title:snapshot.query,data:{kind:'search',...snapshot}});
      if(panel.open)await reload();
    }};
}

export function indexingTools(c,{edition,name}){
  const {node,text,t,button,request,waitJob}=c;
  const panel=section(c,'index','index'),actions=node('div',null,'studio-actions');
  const status=node('p'),list=node('div',null,'search-index-summary');
  status.setAttribute('aria-live','polite');
  let active=null;
  async function run(action){
    if(active)return;
    const selected=edition();if(!selected||!selected.length){status.textContent=t(key('choose'));return;}
    if(action==='remove'&&!confirm(t(key('index.confirm'))))return;
    active=new AbortController();list.replaceChildren();status.textContent=t('common.loading');
    for(const b of actions.children)b.disabled=b!==cancel;
    try{
      const initial=await request('search/index',{action,edition:selected});
      const result=await waitJob(initial,{signal:active.signal,onProgress:p=>{
        if(p.edition)status.textContent=[name(p.edition),p.completed+1+' / '+p.total,
          t(key('index.rows'))+' '+(p.rows||0)].join(' · ');
      }});
      status.textContent=(result.bytes/1048576).toFixed(1)+' MiB · '+result.elapsed_ms+' ms';
      for(const row of result.indexes){
        list.append(node('p',[name(row.edition),t(key('index.'+row.status)),row.rows&&t(key('index.rows'))+' '+row.rows,
          row.bytes&&(row.bytes/1048576).toFixed(1)+' MiB',row.fts&&'FTS5'].filter(Boolean).join(' · ')));
      }
    }catch(error){status.textContent=t(error.name==='AbortError'?'common.cancelled':'common.failed');}
    finally{active=null;for(const b of actions.children)b.disabled=b===cancel;}
  }
  for(const action of ['status','build','verify','rebuild','remove']){
    const b=button(key('index.'+action),()=>run(action));b.dataset.indexAction=action;actions.append(b);
  }
  const cancel=button('common.cancel',()=>active?.abort());cancel.disabled=true;actions.append(cancel);
  panel.append(text('p','search.indexHelp','notice'),actions,status,list);
  return panel;
}

export function describeScope(c,params,value,{name,bookName}){
  const {node,text,t}=c;
  const scope=section(c,'coverage','coverage');
  const details=[t(key(value.mode)),t(key(params.diacritics)),params.case_sensitive&&t(key('case')),
    params.whole&&t(key('whole')),params.historical&&t(key('historical')),params.within&&t(key('within'))+' · '+params.within,
    params.marks&&t(key(params.marks)),params.current&&Object.values(params.current).join('.'),
    params.language,...['chapter_from','chapter_to','verse_from','verse_to'].map(k=>params[k]!=null&&t(key(k))+' '+params[k])];
  if(value.mode==='proximity')details.push(t(key('distance'))+' '+params.distance);
  const summary=node('p',details.filter(Boolean).join(' · '),'meta');
  if(!value.scope.length)scope.append(text('p',key('emptyCoverage')));
  for(const {edition,books} of value.scope)scope.append(node('p',name(edition)+' · '+books.map(bookName).join(', ')));
  const title=node('p',value.scope.map(o=>name(o.edition)).join(' · ')||t(key('emptyCoverage')),'search-domain');
  return {scope,title,summary};
}

export function concordance(c,value,{name,bookName}){
  const {node,text,t,button}=c;
  const stats=value.stats,totals=node('dl',null,'search-totals');
  const report=section(c,'concordance','concordance');
  const number=new Intl.NumberFormat(c.language());
  for(const [label,k] of [['verses','verses'],['occurrences','occurrences'],['chapters','chapters'],['booksCount','books'],['translations','translations']]){
    const cell=node('div');cell.dataset.stat=k;cell.append(text('dt',key(label)),node('dd',number.format(stats[k])));totals.append(cell);
  }
  report.append(text('p',key('policy'),'notice'));
  if(!value.total_exact)report.append(text('p',key('partialCount'),'notice',{total:value.total,query:value.query}));
  const chapters=stats.by_chapter.map(([id,b,ch,n])=>[name(id)+' · '+bookName(b)+' '+ch,n]);
  const testament=k=>t(key(({OT:'oldTestament',NT:'newTestament',DC:'deuterocanon'})[k]||'other'));
  if(chapters.length&&stats.occurrences){
    const first=chapters.reduce((a,b)=>a[1]>=b[1]?a:b);
    report.append(node('p',t(key('most'))+' · '+first[0]+' · '+number.format(first[1])));
  }
  for(const [k,label] of [['by_translation',name],['by_testament',testament],['by_book',bookName],['by_chapter',null]]){
    const data=label?Object.entries(stats[k]).map(([id,count])=>[label(id),count]):chapters;
    if(!data.length)continue;
    const group=section(c,k),rows=node('div',null,'search-bars');
    data.sort((a,b)=>b[1]-a[1]);
    let offset=0;
    function page(){
      for(const [name,count] of data.slice(offset,offset+50)){
        const line=node('div'),bar=node('meter');
        bar.max=Math.max(1,data[0][1]);bar.value=count;bar.setAttribute('aria-label',name);
        line.append(node('span',name),bar,node('strong',number.format(count)));rows.append(line);
      }
      offset+=50;more.hidden=offset>=data.length;
    }
    const more=button(key('moreRows'),page);page();
    group.append(rows,more);group.open=k==='by_translation'||k==='by_testament';report.append(group);
  }
  return {totals,report};
}
