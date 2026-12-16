/** Voice Center. Catalogue, file transfer and preview are independent of the reading cursor. */
import {describeVoice,filterVoices,localName,previewText,voiceKey} from './voice-catalog.js';

export function createVoiceCenter(c,host) {
  const {t,node,text,button,field,options,dialog,request,waitJob,language}=c;
  const {settings,save,isAndroid,providerName,explain}=host;
  const panel=dialog('audio.voices',{id:'studio-voices-dialog',wide:true});
  const fieldId=(f,id)=>{f.input.id=id; f.label.htmlFor=id;return f;};
  const details=(title,cls='')=>{
    const d=node('details',null,cls);d.append(text('summary',title));return d;
  };
  const filter=fieldId(field('audio.filter','search'),'studio-voice-filter');
  filter.input.autocomplete='off';
  const reset=button('audio.clear',clear);
  const sticky=node('div',null,'voice-sticky');
  const top=node('div',null,'voice-query');top.append(filter.label,reset);
  const counts=node('p',null,'voice-totals');counts.id='studio-voice-count';counts.setAttribute('aria-live','polite');
  const status=node('p');status.id='studio-voice-status';status.setAttribute('role','status');
  const progress=node('progress');progress.id='studio-voice-progress';progress.hidden=true;
  const cancel=button('common.cancel',cancelTransfer);cancel.id='studio-voice-job-cancel';cancel.hidden=true;
  const stop=button('audio.stopSample',()=>host.stop());stop.id='studio-voice-preview-stop';stop.hidden=true;
  const progressRow=node('div',null,'voice-progress');progressRow.append(status,progress,cancel,stop);
  sticky.append(top,counts,progressRow);
  const tabs=node('div',null,'studio-actions voice-tabs');
  for(const key of ['all','installed','download','favorite','ro','storage']){
    const b=button(key==='all'?'audio.all':'audio.tab.'+key,()=>{tab=key;render();});
    b.dataset.voiceTab=key;tabs.append(b);
  }
  const filters=details('audio.filters','fbr-details');
  const grid=node('div',null,'fbr-fields'),fields={};
  for(const [key,label] of Object.entries({country:'country',language:'language',engine:'engines',quality:'quality',
    gender:'gender',sort:'sort',installed:'installedOnly',offline:'offlineOnly',favorite:'favoritesOnly',ignoreMarks:'ignoreMarks'})){
    const check=['installed','offline','favorite','ignoreMarks'].includes(key);
    const f=fieldId(field('audio.'+label,check?'checkbox':'select'),'studio-voice-'+key);
    if(check){f.input.checked=key==='ignoreMarks';f.label.classList.add('fbr-check');}
    fields[key]=f.input;grid.append(f.label);f.input.addEventListener('change',render);
  }
  filters.append(grid);
  const preview=details('audio.sample','fbr-details');
  const sample=fieldId(field('audio.previewText','textarea'),'studio-voice-preview-text');
  sample.input.maxLength=2000;sample.input.dir='auto';sample.input.rows=2;
  sample.input.addEventListener('input',()=>{custom=!!sample.input.value.trim();});
  const previewActions=node('div',null,'studio-actions');
  previewActions.append(button('audio.resetSample',()=>{custom=false;example(sampleCode);}),
    button('audio.playVerse',()=>host.playVerse()),button('audio.playSelection',()=>host.playSelection()));
  preview.append(sample.label,previewActions);
  const system=details('audio.device','fbr-details');
  const speechMode=fieldId(field('audio.speechMode','select'),'studio-speech-mode');
  const systemEngine=fieldId(field('audio.systemEngine','select'),'studio-system-engine');
  const engineDiagnostics=node('p',null,'notice');engineDiagnostics.id='studio-engine-diagnostics';
  const help=node('p',null,'notice');
  const windows=button('audio.windowsSettings',async()=>{
    await request(isAndroid()?'android-voices':'windows-voices');
    status.textContent=t(isAndroid()?'audio.androidOpened':'audio.windowsOpened');
  });windows.id='studio-windows-voices';
  system.append(help,speechMode.label,systemEngine.label,engineDiagnostics,windows);
  const importInput=node('input');Object.assign(importInput,{type:'file',multiple:true,accept:'.zip,.onnx,.onnx.json',hidden:true,id:'studio-voice-files'});
  const importButton=button('audio.import',async()=>{
    if(!window.confirm(t('audio.importHelp')))return;
    if(isAndroid())await transfer('import');else importInput.click();
  });importButton.id='studio-voice-import';
  importInput.addEventListener('change',async()=>{
    const files=[...importInput.files];importInput.value='';
    if(files.length)await transfer('import',null,files);
  });
  const refresh=button('audio.refresh',()=>host.refresh(true));
  const tools=node('div',null,'studio-actions voice-tools');
  tools.append(importButton,importInput,refresh,button('audio.playback',()=>host.openPlayback()));
  const list=node('div',null,'studio-voice-list');list.id='studio-voice-list';
  const storage=node('p',null,'meta');
  const secondary=node('div',null,'voice-additional');secondary.append(filters,preview,system);
  panel.body.append(sticky,tabs,tools,secondary,storage,list);
  panel.footer.append(text('small','audio.closeCancels'));
  let tab='all',busy=false,controller=null,job=null,custom=false,sampleCode=null,voices=[];
  let lastCatalog=null,lastLanguage=null,refreshing=false,count=36;
  const size=bytes=>new Intl.NumberFormat(language(),{maximumFractionDigits:1}).format(bytes/1048576)+' MiB';
  const quality=value=>value&&(['low','medium','high'].includes(value)?t('audio.'+value):value);
  const example=code=>{sampleCode=code||host.language();if(!custom)sample.input.value=previewText(sampleCode,language());};
  function clear(){
    tab='all';filter.input.value='';
    for(const [k,f] of Object.entries(fields)){
      if(f.type==='checkbox')f.checked=k==='ignoreMarks';
      else f.value=k==='sort'?'installed':'';
    }
    render();filter.input.focus();
  }
  let initialSort=true;
  function populate(){
    const items=(key,values,heading,change='')=>{
      const control=fields[key];
      const choices=heading?[['',t('audio.'+heading)],...values]:values;
      options(control,choices,choices.some(([v])=>v===control.value)?control.value:change);
    };
    const unique=(key,label)=>[...new Map(voices.filter(v=>v[key]).map(v=>[String(v[key]),label(v)])).entries()]
      .sort((a,b)=>a[1].localeCompare(b[1],language()));
    items('country',unique('region',v=>v.country),'country');
    items('language',unique('code',v=>v.languageName),'language');
    items('engine',unique('provider',v=>providerName(v.provider)),'engines');
    items('quality',unique('quality',v=>quality(v.quality)),'quality');
    items('gender',['female','male'].map(v=>[v,t('audio.'+v)]),'gender');
    items('sort',['name','reverse','country','language','provider','quality','size','installed','favorite','recent']
      .map(v=>[v,t('audio.sort.'+v)]),null,'installed');
    if(initialSort){fields.sort.value='installed';initialSort=false;}
    filter.input.placeholder=t('audio.placeholder');
    progress.setAttribute('aria-label',t('audio.downloadProgress'));
    windows.dataset.studioKey=isAndroid()?'audio.androidSettings':'audio.windowsSettings';
    windows.textContent=t(windows.dataset.studioKey);
    help.textContent=t(isAndroid()?'audio.androidVoicesHelp':'audio.voicesHelp');
    if(!sampleCode)example(host.language());
  }
  function modelDetails(v){
    const info=details(v.managed?'audio.details':'audio.voiceDetails','voice-info');
    info.addEventListener('toggle',()=>{
      if(!info.open||info.dataset.ready)return;
      info.dataset.ready='true';
      const line=(label,value)=>{if(value)info.append(node('p',label+' · '+value,'meta'));};
      const link=(key,url)=>{
        if(!url?.startsWith('https://huggingface.co/'))return;
        const a=text('a',key);Object.assign(a,{href:url,target:'_blank',rel:'noreferrer noopener'});info.append(a);
      };
      line(t('audio.id'),v.id);
      line(t('audio.sort.language'),[v.nativeName,v.language,v.accent].filter(Boolean).join(' · '));
      line(t('audio.provider'),v.engine_name||v.engine_package||providerName(v.provider));
      if(v.gender)info.append(text('p','audio.'+v.gender,'meta'));
      if(v.managed) {
        info.append(node('p',[v.architecture,v.piper_version,v.sample_rate&&v.sample_rate+' Hz'].filter(Boolean).join(' · '),'meta'));
        if(v.download_bytes)info.append(text('p','audio.requirements','meta',{size:size(v.download_bytes+8388608)}));
        if(v.storage_bytes)info.append(text('p','audio.storage','meta',{size:size(v.storage_bytes)}));
        line(t('audio.verified'),v.last_verified?new Date(v.last_verified).toLocaleString(language()):null);
        line('SHA-256',v.checksum);line('Git',v.commit);
        if(v.license)info.append(node('p',v.license,'meta'));
        if(v.attribution)info.append(node('p',v.attribution,'meta'));
        link('audio.source',v.repository);link('audio.license',v.license_url);
      }
    });
    return info;
  }
  function card(v) {
    const article=node('article',null,'studio-voice-card');
    article.dataset.provider=v.provider;article.dataset.voice=v.id;
    const saved=settings.byLanguage[v.code];
    const current=saved?.voice===v.id&&saved?.provider===v.provider;
    if(current)article.classList.add('voice-default');
    const header=node('div',null,'voice-name');header.append(node('h3',v.name));
    if(current)header.append(text('span','audio.default','voice-badge',{language:v.languageName}));
    if(v.favorite)header.append(node('span','★','voice-star'));
    const statusKey=v.runtime_available===false?'runtimeMissing':v.needs_repair?'needsRepair':
      !v.installed&&v.provider==='android-native'?'systemMissing':
      v.installed?(v.network_required?'networkVoice':v.offline?'available':'voiceAvailabilityUnknown'):
      v.partial_bytes?'pausedDownload':'notInstalled';
    const name=[v.languageName,v.country].filter(Boolean).join(' — ');
    if(v.provider==='android-native'&&!v.installed)header.append(text('span',v.network_required?'audio.networkVoice':'audio.voiceAvailabilityUnknown','meta'));
    const engine=[providerName(v.provider),v.engine_name,quality(v.quality)].filter(Boolean).join(' · ');
    const caption=[t('audio.'+statusKey),v.managed&&v.installed&&v.storage_bytes?size(v.storage_bytes):
      v.download_bytes?size(v.download_bytes):null,v.partial_bytes?size(v.partial_bytes):null].filter(Boolean);
    article.append(header,node('p',name,'voice-language'),node('p',engine,'meta'),node('p',caption.join(' · '),'voice-state'));
    if(v.attribution)article.append(node('p',v.attribution+' · '+v.license,'meta'));
    const actions=node('div',null,'studio-actions');
    function action(label,fn,attr,cls='') {
      const b=button('audio.'+label,fn,cls);b.dataset[attr]=v.id;
      b.setAttribute('aria-label',t('audio.'+label)+' · '+v.name);b.disabled=busy||refreshing;actions.append(b);
      return b;
    }
    if(!v.installed&&v.provider==='android-native')action('androidSettings',()=>windows.click(),'voiceSettings');
    if(v.installed||v.downloadable)action('preview',()=>listen(v),'voicePreview','fbr-accent');
    if(v.installed)action('useVoice',()=>{
      if(!consent(v))return;
      host.choose(v);status.textContent=t('audio.default',{language:v.languageName})+' · '+v.name;render();
    },'voiceDefault');
    if(v.downloadable&&!v.needs_repair)action(v.partial_bytes?'resume':'install',()=>transfer('install',v),'voiceInstall');
    action(v.favorite?'unfavorite':'favorite',()=>{
      settings.favorites=v.favorite?settings.favorites.filter(k=>k!==v.key):[...settings.favorites,v.key];
      save();render();
    },'voiceFavorite').setAttribute('aria-pressed',String(v.favorite));
    article.append(actions);
    const extra=modelDetails(v);
    if(v.managed&&(v.removable||v.installed)) {
      const manage=node('div',null,'studio-actions voice-manage');
      if(v.installed)manage.append(button('audio.verify',()=>transfer('verify',v)));
      if(!v.bundled) {
        const repair=button('audio.repair',()=>transfer('repair',v));repair.dataset.voiceRepair=v.id;manage.append(repair);
      }
      if(v.removable){
        const remove=button('audio.remove',()=>transfer('remove',v));remove.dataset.voiceRemove=v.id;manage.append(remove);
      }
      manage.querySelectorAll('button').forEach(b=>b.disabled=busy||refreshing);
      if(tab==='storage'||v.needs_repair)article.append(manage);else extra.append(manage);
    }
    article.append(extra);
    return article;
  }
  function render(force=false) {
    if(!panel.element.open&&!force)return;
    const catalog=host.catalog();
    const update=lastCatalog!==catalog||lastLanguage!==language();
    if(update){
      lastCatalog=catalog;lastLanguage=language();
      voices=catalog.voices.map(v=>describeVoice(v,lastLanguage,settings));populate();
    }
    const favorites=new Set(settings.favorites);
    for(const v of voices){v.favorite=favorites.has(v.key);v.lastUsed=settings.used[v.key]||0;}
    const filters={query:filter.input.value,tab};
    for(const [k,f] of Object.entries(fields))filters[k]=f.type==='checkbox'?f.checked:f.value;
    const results=filterVoices(voices,filters,language());
    if(filters.sort==='installed'){
      const rank=v=>v.installed?(settings.byLanguage[v.code]?.voice===v.id?0:1):v.downloadable?2:3;
      results.sort((a,b)=>rank(a)-rank(b)||Number(!!a.noncommercial)-Number(!!b.noncommercial));
    }
    const totalBytes=voices.reduce((sum,v)=>sum+(v.storage_bytes||0)+(v.partial_bytes||0),0);
    counts.textContent=t('audio.counts',{total:results.length,installed:results.filter(v=>v.installed).length,
      download:results.filter(v=>v.downloadable).length});
    const unavailable=results.filter(v=>!v.installed&&!v.downloadable).length;
    if(unavailable)counts.textContent+=' · '+t('audio.unavailableCount',{count:unavailable});
    storage.hidden=tab!=='storage';storage.textContent=t('audio.storage',{size:size(totalBytes)});
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.voiceTab===tab));
    refresh.disabled=importButton.disabled=busy||refreshing;
    const expanded=new Set([...list.querySelectorAll('.voice-info[open]')].map(e=>voiceKey({provider:e.closest('article').dataset.provider,id:e.closest('article').dataset.voice})));
    const prior=document.activeElement,owner=prior?.closest('.studio-voice-card')?.dataset,focusKey=prior?.dataset?.studioKey;
    const elements=results.slice(0,count).map(v=>{
      const el=card(v);if(expanded.has(v.key))el.querySelector('.voice-info').open=true;return el;
    });
    list.replaceChildren(...elements);
    if(owner&&focusKey){
      const target=elements.find(el=>el.dataset.voice===owner.voice&&el.dataset.provider===owner.provider);
      const next=[...(target?.querySelectorAll('button')||[])].find(el=>el.dataset.studioKey===focusKey);
      if(next&&!next.disabled)next.focus({preventScroll:true});
    }
    if(results.length>count){
      const more=button('audio.more',()=>{
        const start=count;count+=36;render();list.children[start]?.querySelector('button')?.focus({preventScroll:true});
      });
      more.className='voice-more';list.append(more);
    }
    if(!results.length)list.append(text('p',refreshing?'common.loading':'audio.noVoices'));
  }
  function consent(v){return v.offline||window.confirm(t('audio.networkConfirm'));}
  async function listen(v) {
    if(busy||!consent(v))return;
    if(!v.installed){
      if(!window.confirm(t('audio.confirmPreview',{voice:v.name,size:size(v.download_bytes)})))return;
      if(!await transfer(v.needs_repair?'repair':'install',v))return;
      v=voices.find(other=>other.key===v.key);
      if(!v?.installed)return;
    }
    example(v.code);stop.hidden=false;status.textContent=t('audio.preview')+' · '+v.name;
    await host.preview(v,sample.input.value);
  }
  async function pick(handles,files) {
    if(isAndroid()){
      const first=await request('voice/pick',{});
      if(!first.handle)return false;
      handles.push(first.handle);
      if(!first.filename.toLowerCase().endsWith('.zip')){
        status.textContent=t('audio.pickPair');
        if(!window.confirm(status.textContent))return false;
        const second=await request('voice/pick',{});
        if(!second.handle)return false;
        handles.push(second.handle);
      }
    } else {
      if(!files?.length||files.length>2)throw Error();
      for(const file of files) {
        if(file.size>268435456)throw Error();
        const response=await fetch('/api/studio/voice/upload',{method:'POST',headers:{'X-Filename':encodeURIComponent(file.name)},
          body:file,signal:controller.signal});
        const data=await response.json();
        if(!response.ok||!data.handle)throw Error();
        handles.push(data.handle);
      }
    }
    return true;
  }
  function cancelTransfer(){
    controller?.abort();
    if(job)request('job/cancel',{id:job}).catch(()=>{});
  }
  async function transfer(action,v,files) {
    if(busy||refreshing)return false;
    if(action==='remove'&&!window.confirm(t('audio.confirmRemove',{voice:v.name})))return false;
    if(v?.noncommercial&&['install','repair'].includes(action)&&
        !window.confirm(v.attribution+' · '+v.license+'\n'+t('audio.noncommercial',{voice:v.name})))return false;
    const handles=[];
    busy=true;controller=new AbortController();render();
    progress.removeAttribute('value');progress.hidden=cancel.hidden=action==='remove';
    status.textContent=t(action==='verify'?'audio.testing':'common.loading');
    try{
      await host.settle();
      if(action==='import'&&!await pick(handles,files)){status.textContent=t('common.cancelled');return false;}
      if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
      const payload=action==='import'?{handles,confirmed:true}:{voice:v.id,confirmed:true};
      const initial=await request('voice/'+action,payload);
      if(action!=='remove'){
        job=initial.id;
        await waitJob(initial,{signal:controller.signal,onProgress:p=>{
          if(p.phase==='verify'||action==='verify')status.textContent=t('audio.testing');
          else if(p.total_bytes){
            progress.max=p.total_bytes;progress.value=p.downloaded_bytes||0;
            status.textContent=t(action==='import'?'audio.import':'audio.downloading',{percent:Math.round(100*progress.value/progress.max)})+
              ' · '+size(progress.value)+' / '+size(progress.max);
          }
        }});
      }
      status.textContent=t(action==='remove'?'audio.removed':'audio.installed');
      return true;
    } catch(error) {
      status.textContent=action==='import'&&error.name!=='AbortError'?t('audio.invalidImport'):explain(error);
      return false;
    } finally {
      if(job&&controller.signal.aborted)await request('job?id='+job).then(j=>waitJob(j)).catch(()=>{});
      if(handles.length&&!job)await request('voice/discard',{handles,confirmed:true}).catch(()=>{});
      job=null;controller=null;cancel.disabled=true;
      try{await host.refresh(true);}finally{busy=false;progress.hidden=cancel.hidden=true;cancel.disabled=false;render();}
    }
  }
  async function open(query){
    if(!panel.element.open)panel.open();
    if(typeof query==='string'){clear();filter.input.value=query;}
    example(host.language());render();panel.element.scrollTop=0;panel.body.scrollTop=0;
    filter.input.focus({preventScroll:true});filter.input.select();
    if(busy)return;
    status.textContent=t('common.loading');
    try{await host.refresh(true);if(!busy)status.textContent='';}catch(error){status.textContent=explain(error);}
  }
  function playbackChanged(detail) {
    stop.hidden=!detail.preview||detail.finished||detail.state==='error';
    if(detail.preview&&detail.message)status.textContent=detail.message;
  }
  filter.input.addEventListener('input',()=>{count=36;render();});
  panel.element.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel.close();}
  });
  panel.onClose(cancelTransfer);
  c.subscribe(()=>{lastCatalog=null;render();});
  return {open,render,speechMode,systemEngine,engineDiagnostics,playbackChanged,
    setRefreshing(value){refreshing=value;render();},destroy(){panel.element.remove();}};
}
