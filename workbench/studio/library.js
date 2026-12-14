/* Private, guided library acquisition. No text is interpreted as HTML or SQL. */
export function createLibrary(c,{reader,onImport=()=>{}}={}){
  const {node,text,button,field,dialog,request,waitJob,options}=c;
  let ready,main,imp,down,sql,info=null,source=null,active=null,preview=null,versionSelection=null,sourceEpoch=0;
  const load=()=>ready??=c.namespace('library');
  const key=s=>'library.'+s;
  const select=(name,entries,value)=>{const f=field(key(name),'select');setChoices(f.input,entries,value);return f;};
  function setChoices(input,entries,value){input.replaceChildren(...entries.map(([v,k,raw=false])=>{const o=raw?node('option',k):text('option',key(k));o.value=String(v);return o;}));if(value!=null)input.value=String(value);}
  const append=(parent,...items)=>parent.append(...items.map(x=>x?.label||x));
  function progressAt(target,p){target.textContent=c.t(key('progress'),{rows:p.rows??p.bytes??0});}
  async function work(initial,target){const controller=new AbortController();active={initial,controller};try{return await waitJob(initial,{signal:controller.signal,onProgress:p=>progressAt(target,p)});}finally{active=null;}}
  async function cancel(){if(active){active.controller.abort();if(active.initial.import_id)await request('library/cancel',{id:active.initial.import_id}).catch(()=>{});}}
  async function refreshed(){await reader?.refresh?.();await onImport();}
  async function open(){
    await load();main??=dialog(key('title'),{id:'studio-library-dialog',wide:true});main.body.replaceChildren();
    const bar=node('div',null,'studio-actions'),list=node('div'),status=text('p',key('loading'));
    bar.append(button(key('add'),()=>openImport()),button(key('download'),()=>openDownload()));
    const capabilities=await request('capabilities').catch(()=>({}));if(capabilities.sql_server!==false)bar.append(button(key('sqlServer'),()=>openSQLServer()));
    bar.append(button(key('reindex'),async()=>{await request('library/reindex',{});c.notify(c.t(key('reindexed')));}));main.body.append(bar,status,list);main.open();
    const data=await request('library');status.remove();
    const pdfs=await request('library/pdfs');
    for(const doc of pdfs){const link=node('a',doc.name);link.href='/api/studio/library/pdf?id='+encodeURIComponent(doc.id);link.target='_blank';link.rel='noopener';list.append(link);}
    for(const e of data.editions){const card=node('section',null,'studio-card');card.append(node('h3',e.name),node('p',[e.language,e.origin,e.status||'ready'].join(' · ')),node('p',e.license));
      if(!e.status||e.status==='ready'){const stats=await request('library/stats?edition='+encodeURIComponent(e.id));card.append(text('p',key('statistics'),'',stats));}
      if(e.metadata?.draft)card.append(text('p',key('draftWarning'),'studio-warning'));
      if(e.origin==='personal')card.append(text('p',key('privateWarning')));
      const controls=node('div',null,'studio-actions');if(!e.status||e.status==='ready')controls.append(button(key('read'),async()=>{await reader?.open?.({...reader.getPosition(),edition:e.id});main.close();}));
      if(e.origin==='personal'&&e.metadata.export_allowed!==false)controls.append(button(key('exportEdition'),async()=>{if(!window.confirm(c.t(key('exportConfirm'),{name:e.name})))return;const status=text('p',key('loading'));card.append(status);const artifact=await work(await request('library/export',{edition:e.id,confirmed:true}),status);status.replaceChildren(text('p',key('exportReady'),'',{bytes:artifact.bytes,sha256:artifact.sha256}),button(key('savePackage'),()=>request('library/export/save',{id:artifact.id})));const a=text('a',key('downloadPackage'));a.href='/api/studio/library/export/file?id='+encodeURIComponent(artifact.id);a.download=artifact.filename;status.append(a);}));if(e.origin==='personal')controls.append(button(key('remove'),async()=>{if(!window.confirm(c.t(key('removeConfirm'),{name:e.name})))return;await request('library/remove',{edition:e.id,confirmed:true});await refreshed();await open();}));card.append(controls);list.append(card);}
    if(data.jobs?.some(j=>j.status!=='COMPLETE')){list.append(text('h3',key('unfinished')));for(const j of data.jobs.filter(j=>j.status!=='COMPLETE')){const item=node('section',null,'studio-card');item.append(node('p',`${j.edition_id} · ${j.status} · ${j.inserted}`));if(['FAILED','CANCELLED'].includes(j.status))item.append(button(key('resume'),async()=>{const p=text('p',key('loading'));item.append(p);const r=await work(await request('library/resume',{id:j.id}),p);if(r.status==='COMPLETE')await refreshed();await open();}));else item.append(button(key('cancel'),async()=>{await request('library/cancel',{id:j.id});await open();}));list.append(item);}}
  }
  function mappingUI(parent){
    let start=null,agree=null,revision=0;
    const table=select('table',info.tables.map(t=>[t.name,t.name,true]));parent.append(table.label);
    const fields={},grid=node('div',null,'studio-grid');parent.append(grid);
    for(const name of ['book','chapter','verse','endVerse','text','recordId','editionColumn']){fields[name]=field(key(name),'select');grid.append(fields[name].label);fields[name].input.addEventListener('change',invalidate);}
    const editionValue=field(key('editionValue')),name=field(key('editionName'),'text',versionSelection?.name||source?.filename||''),language=field(key('language'),'text',versionSelection?.language||'und'),sourceName=field(key('source'),'text',''),license=field(key('license'),'text',c.t(key('privateRights'))),sourceId=field(key('sourceId'),'text',versionSelection?.source_edition_id||''),bookMap=field(key('bookMap'),'textarea','{}');
    const allowExport=field(key('allowExport'),'checkbox');
    for(const f of [editionValue,name,language,sourceName,license,allowExport,sourceId,bookMap]){grid.append(f.label);f.input.addEventListener('input',invalidate);}
    function fill(){const cols=info.tables.find(t=>t.name===table.input.value)?.columns||[];const names={book:['book','Book'],chapter:['chapter','Chapter'],verse:['verse','start_verse','StartVerse'],endVerse:['end_verse','EndVerse'],text:['text','verseText','OriginalText'],recordId:['id','source_record_id','SourceRecordId'],editionColumn:['version_id']};
      for(const [kind,f]of Object.entries(fields)){setChoices(f.input,[['','chooseColumn'],...cols.map(v=>[v,v,true])]);f.input.value=names[kind].find(v=>cols.includes(v))||'';}
      invalidate();
    }
    table.input.addEventListener('change',fill);table.input.value=info.source_edition_selector?.mapping_template?.table||info.tables[0]?.name;fill();
    if(versionSelection){editionValue.input.value=versionSelection.source_edition_id;fields.editionColumn.input.value=info.source_edition_selector?.mapping_template?.edition_column||'';}
    const out=node('div',null,'studio-preview');agree=field(key('confirmImport'),'checkbox');start=button(key('start'),async()=>{
      const value=read();if(!agree.input.checked||!preview?.valid)return;
      const initial=await request('library/import',{inspection_id:info.inspection_id,...value,confirmed:true});start.disabled=true;
      try{const result=await work(initial,out);if(result.status==='COMPLETE'){c.notify(c.t(key('imported'),{rows:result.inserted}));await refreshed();out.replaceChildren(text('p',key('imported'),'',{rows:result.inserted}),button(key('read'),async()=>{await reader?.open?.({edition:result.edition_id});imp.close();}));}else out.replaceChildren(text('p',key('cancelled')));}finally{start.disabled=false;}
    });agree.input.checked=false;start.disabled=true;
    function invalidate(){revision++;preview=null;if(start)start.disabled=true;if(agree)agree.input.checked=false;}
    function read(){let bm;try{bm=JSON.parse(bookMap.input.value);}catch{throw Error(c.t(key('invalidBookMap')));}if(!bm||typeof bm!=='object'||Array.isArray(bm))throw Error(c.t(key('invalidBookMap')));
      return{mapping:{table:table.input.value,book:fields.book.input.value,chapter:fields.chapter.input.value,verse:fields.verse.input.value,text:fields.text.input.value,...(fields.endVerse.input.value?{end_verse:fields.endVerse.input.value}:{}),...(fields.recordId.input.value?{source_record_id:fields.recordId.input.value}:{}),...(fields.editionColumn.input.value?{edition_column:fields.editionColumn.input.value,edition_value:editionValue.input.value}:{}),book_map:bm},metadata:{name:name.input.value,language:language.input.value,source:sourceName.input.value||c.t(key('privateSource')),license:license.input.value,source_edition_id:sourceId.input.value||null,export_allowed:allowExport.input.checked}};
    }
    const previewButton=button(key('preview'),async()=>{const requestedRevision=revision;const value=await request('library/preview',{inspection_id:info.inspection_id,...read()});if(requestedRevision!==revision){c.notify(c.t(key('previewChanged')),true);return;}preview=value;out.replaceChildren(text('p',key('counts'),'',value.counts),text('p',key('nativeWarning')));const table=node('table',null,'studio-table'),tbody=node('tbody');for(const r of preview.sample){const tr=node('tr');tr.append(node('td',`${r.book}.${r.chapter}.${r.verse}`),node('td',r.text));tbody.append(tr);}table.append(tbody);out.append(table);start.disabled=!preview.valid||!agree.input.checked;});
    agree.input.addEventListener('change',()=>start.disabled=!preview?.valid||!agree.input.checked);parent.append(previewButton,out,agree.label,start);
    return{applyEdition(e){versionSelection=e;editionValue.input.value=e.source_edition_id;fields.editionColumn.input.value=info.source_edition_selector?.mapping_template?.edition_column||'';name.input.value=e.name;language.input.value=e.language||'und';sourceId.input.value=e.source_edition_id;invalidate();}};
  }
  async function showInspection(result){
    const target=imp.body.querySelector('.library-inspection');target.replaceChildren();info=result;preview=null;
    if(result.requires_member_selection){const member=select('zipMember',result.members.map(n=>[n,n,true]));append(target,member,button(key('inspectMember'),()=>inspect(member.input.value)));return;}
    target.append(text('p',key('nativeWarning')),node('p',`${result.format} · ${result.size} · SHA-256 ${result.sha256}`));
    if(result.document){
      target.append(text('p',key('pdfInfo')),button(key('addPdf'),async()=>{
        await request('library/pdf/import',{inspection_id:result.inspection_id,name:source.filename});
        imp.close();await open();
      }));return;
    }
    if(result.counts)target.append(text('p',key('counts'),'',result.counts));
    const mappingHost=node('div');target.append(mappingHost);const mapper=mappingUI(mappingHost);
    if(result.source_edition_selector?.available){const selector=node('fieldset'),legend=text('legend',key('sourceEditions')),query=field(key('findEdition')),choose=field(key('chooseEdition'),'select'),note=node('p');let offset=0,total=0;
      const loadVersions=async()=>{const r=await request('library/editions?'+new URLSearchParams({inspection_id:result.inspection_id,query:query.input.value,limit:50,offset}));total=r.total;choose.input.replaceChildren(text('option',key('chooseEdition')));choose.input.firstChild.value='';for(const e of r.editions){const o=node('option',`${e.name} · ${e.language} · ${e.source_edition_id}`);o.value=e.source_edition_id;o._edition=e;choose.input.append(o);}note.textContent=c.t(key('editionPage'),{first:Math.min(offset+1,total),last:Math.min(offset+50,total),total});};
      choose.input.addEventListener('change',()=>{const e=choose.input.selectedOptions[0]?._edition;if(e)mapper.applyEdition(e);});const controls=node('div',null,'studio-actions');controls.append(button(key('find'),async()=>{offset=0;await loadVersions();}),button(key('previous'),async()=>{offset=Math.max(0,offset-50);await loadVersions();}),button(key('next'),async()=>{if(offset+50<total)offset+=50;await loadVersions();}));append(selector,legend,query,controls,choose,note);target.insertBefore(selector,mappingHost);await loadVersions();
    }
  }
  async function inspect(member){const epoch=sourceEpoch;const status=imp.body.querySelector('.library-status');const result=await work(await request('library/inspect',{source_handle:source.source_handle,...(member?{member}:{})}),status);if(epoch!==sourceEpoch)return;await showInspection(result);status.textContent=c.t(key('inspected'));}
  async function useSource(value){if(value.cancelled)return;sourceEpoch++;source=value;versionSelection=null;info=null;imp.body.querySelector('.library-inspection').replaceChildren();imp.body.querySelector('.library-status').textContent=c.t(key('selectedFile'),{name:value.filename||c.t(key('stagedSource'))});imp.body.querySelector('[data-library-inspect]').disabled=false;}
  async function openImport({biblia=false,staged=null,selectedEdition=null}={}){
    await load();imp??=dialog(key('importTitle'),{id:'studio-import-dialog',wide:true});imp.body.replaceChildren();sourceEpoch++;info=null;preview=null;source=null;versionSelection=selectedEdition;
    const explanation=text('p',key(biblia?'bibliaHelp':'importHelp')),status=text('p',key('chooseSource'),'library-status'),pick=button(key('chooseNative'),async()=>useSource(await request('source/choose',{}))),file=field(key('upload'),'file');file.input.accept='.sqlite,.sqlite3,.db,.db3,.csv,.json,.jsonl,.ndjson,.sql,.zip,.xml,.usfm,.sfm,.pdf';
    file.input.addEventListener('change',async()=>{try{const value=file.input.files[0];if(!value)return;if(value.size>256*1024*1024)throw Error(c.t(key('uploadLimit')));const response=await fetch('/api/studio/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(value.name)},body:value});const result=await response.json();if(!response.ok)throw Error(result.error||c.t(key('failed')));await useSource(result);}catch(e){c.notifyError(e);}});
    const inspectButton=button(key('inspect'),()=>inspect());inspectButton.dataset.libraryInspect='';inspectButton.disabled=true;const cancelButton=button(key('cancel'),cancel);append(imp.body,explanation,pick,file,status,inspectButton,cancelButton,node('div',null,'library-inspection'));imp.open();if(staged){await useSource(staged);versionSelection=selectedEdition;await inspect();}
  }
  async function openDownload(){
    await load();down??=dialog(key('downloadTitle'),{id:'studio-download-dialog',wide:true});down.body.replaceChildren();const url=field(key('url'),'url'),hash=field(key('sha256')),auth=select('authentication',[['none','authNone'],['basic','authBasic'],['bearer','authBearer']]),user=field(key('username')),password=field(key('password'),'password'),token=field(key('token'),'password'),status=text('p',key('downloadHelp'));
    password.input.autocomplete='off';token.input.autocomplete='off';function visibility(){user.label.hidden=password.label.hidden=auth.input.value!=='basic';token.label.hidden=auth.input.value!=='bearer';}auth.input.addEventListener('change',visibility);visibility();
    const start=button(key('downloadOnly'),async()=>{start.disabled=true;const body={url:url.input.value,sha256:hash.input.value||null};if(auth.input.value==='basic')body.auth={type:'basic',username:user.input.value,password:password.input.value};if(auth.input.value==='bearer')body.auth={type:'bearer',token:token.input.value};
      try{const initial=await request('library/download',body);password.input.value=token.input.value='';const result=await work(initial,status);status.replaceChildren(text('p',key('downloaded'),'',{bytes:result.bytes}),button(key('inspectDownloaded'),()=>{down.close();return openImport({staged:result});}));}finally{password.input.value=token.input.value='';start.disabled=false;}});append(down.body,url,hash,auth,user,password,token,status,start,button(key('cancel'),cancel));down.open();
  }
  async function openSQLServer(){
    await load();sql??=dialog(key('sqlTitle'),{id:'studio-sqlserver-dialog',wide:true});sql.body.replaceChildren();const server=field(key('server'),'text','(local)'),database=field(key('database')),encrypt=field(key('encrypt'),'checkbox'),trust=field(key('trustCertificate'),'checkbox'),status=text('p',key('sqlHelp')),selection=node('div');encrypt.input.checked=true;trust.input.checked=false;
    const connection=()=>({server:server.input.value,database:database.input.value,encrypt:encrypt.input.checked,trust_server_certificate:trust.input.checked});
    const inspectButton=button(key('inspectConnection'),async()=>{if(!database.input.value.trim())throw Error(c.t(key('databaseRequired')));const result=await work(await request('sqlserver/inspect',connection()),status);selection.replaceChildren();
      const table=select('table',result.tables.map(t=>[JSON.stringify([t.schema_name,t.table_name]),`${t.schema_name}.${t.table_name}`,true])),order=field(key('orderColumn'),'select'),editionColumn=field(key('editionColumn'),'select'),editionValue=field(key('editionValue')),maximum=field(key('maximum'),'number','100000'),profile=select('sqlProfile',[['generic','genericProfile']]);maximum.input.min=1;maximum.input.max=500000;
      const known=result.tables.some(t=>t.schema_name==='corpus'&&t.table_name==='TextUnit')&&result.tables.some(t=>t.schema_name==='corpus'&&t.table_name==='EditionRevision');if(known)setChoices(profile.input,[['generic','genericProfile'],['biblia-corpus-lab','corpusProfile']]);
      function columns(){const [schema_name,table_name]=JSON.parse(table.input.value);const cols=result.columns.filter(c=>c.schema_name===schema_name&&c.table_name===table_name).map(c=>c.column_name);setChoices(order.input,cols.map(v=>[v,v,true]));setChoices(editionColumn.input,[['','noFilter'],...cols.map(v=>[v,v,true])]);}table.input.addEventListener('change',columns);columns();
      const editions=field(key('chooseEdition'),'select');editions.label.hidden=true;let chosen=null;
      profile.input.addEventListener('change',async()=>{editions.label.hidden=profile.input.value!=='biblia-corpus-lab';if(!editions.label.hidden){const data=await work(await request('sqlserver/editions',connection()),status);editions.input.replaceChildren(text('option',key('chooseEdition')));editions.input.firstChild.value='';for(const e of data.editions){const option=node('option',`${e.name} · ${e.language} · ${e.source_edition_id}`);option.value=e.revision_id;option._edition=e;editions.input.append(option);}}});editions.input.addEventListener('change',()=>chosen=editions.input.selectedOptions[0]?._edition||null);
      const stage=button(key('stageSQL'),async()=>{let[schema,tableName]=JSON.parse(table.input.value);const body={...connection(),schema,table:tableName,order_column:order.input.value,maximum:Number(maximum.input.value),profile:profile.input.value};if(profile.input.value==='biblia-corpus-lab'){if(!chosen)throw Error(c.t(key('editionRequired')));Object.assign(body,{schema:'corpus',table:'TextUnit',order_column:'SourceRecordId',edition_value:chosen.revision_id});}else if(editionColumn.input.value)Object.assign(body,{edition_column:editionColumn.input.value,edition_value:editionValue.input.value});
        const staged=await work(await request('sqlserver/stage',body),status);sql.close();return openImport({staged,selectedEdition:chosen});});append(selection,profile,table,order,editionColumn,editionValue,maximum,editions,stage);
    });append(sql.body,server,database,encrypt,trust,status,inspectButton,button(key('cancel'),cancel),selection);sql.open();
  }
  return{open,openImport,openDownload,openSQLServer,cancel};
}
