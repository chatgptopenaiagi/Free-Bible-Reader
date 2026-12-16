/** Offline narration: one cancellable synthesis job, one source unit at a time. */
import {canonicalSpeechLanguage,chooseDefaultVoice,localName,ready,voiceKey} from './voice-catalog.js';
import {createVoiceCenter} from './voice-center.js';
export {canonicalSpeechLanguage,chooseDefaultVoice};

const defaults={speed:1,volume:1,pitch:1,gap:0,sentenceGap:0,chapterGap:0,sleep:0,repeat:false,
  speechMode:'auto',systemEnginePackage:''};
function cleanProfile(source){
  const valid={...defaults};
  for(const [key,min,max] of [['speed',.5,2],['volume',0,1],['pitch',.5,1.5],['gap',0,5000],
    ['sentenceGap',0,5000],['chapterGap',0,30000],['sleep',0,720]]){
    const value=source?.[key];if(Number.isFinite(value)&&value>=min&&value<=max)valid[key]=value;
  }
  if(['auto','piper','android-native'].includes(source?.speechMode))valid.speechMode=source.speechMode;
  if(typeof source?.systemEnginePackage==='string')valid.systemEnginePackage=source.systemEnginePackage;
  valid.repeat=source?.repeat===true;
  return valid;
}
export function splitSentences(text,lang){
  if(typeof Intl.Segmenter==='function'){
    try{return [...new Intl.Segmenter(lang,{granularity:'sentence'}).segment(text)].map(s=>s.segment).filter(s=>s.trim());}catch{}
  }
  return text.split(/(?<=[.!?…])\s+/u).filter(s=>s.trim());
}
export function utteranceParts(text,code,sentenceGap,native){
  if(!native)return sentenceGap?splitSentences(text,code):[text];
  // Keep the first sound and cancellation responsive on slower phones.
  const parts=[];
  for(const sentence of sentenceGap||text.length>160?splitSentences(text,code):[text]){
    let remaining=Array.from(sentence);
    while(remaining.length>160){
      let end=160;
      while(end>85&&!/\s/u.test(remaining[end-1]))end--;
      if(end===85)end=160;
      while(end<remaining.length&&/\p{M}/u.test(remaining[end]))end++;
      parts.push(remaining.splice(0,end).join(''));
    }
    if(remaining.length)parts.push(remaining.join(''));
  }
  return parts.filter(s=>s.trim());
}
export async function createAudioStudio(common,{reader,getSelection,platform}){
  await common.namespace('audio');
  const {t,node,text,button,field,options,dialog,request,waitJob,notify}=common;
  const STORAGE='free-bible-reader.audio.v1';
  let catalog={platform,voices:[],providers:[]},catalogReady=false;
  const settings={...defaults,provider:null,voice:null,scope:'selection',byLanguage:{},listening:{},profiles:{},used:{},favorites:[]};
  try{
    const saved=JSON.parse(localStorage.getItem(STORAGE)||'null');
    if(saved?.version===1){
      for(const k of ['provider','voice','scope'])if(typeof saved[k]==='string')settings[k]=saved[k];
      for(const key of ['listening','byLanguage','profiles','used'])
        if(saved[key]&&typeof saved[key]==='object'&&!Array.isArray(saved[key]))settings[key]=saved[key];
      if(Array.isArray(saved.favorites))settings.favorites=saved.favorites.filter(v=>typeof v==='string');
      Object.assign(settings,cleanProfile(saved));
    }
  }catch{}
  let activeLanguage=null,plan=null,epoch=0,clipEpoch=0,activeJob=null,serial=Promise.resolve(),
    paused=false,preparing=false,generating=false,finished=false,currentItem=null,
    refreshPromise=null,selectionSnapshot=null,state='idle',sleepTimer=null,session=false,lastUpdate='',errorText='';
  const media=node('audio');media.id='studio-audio-source';media.hidden=true;media.preload='auto';media.volume=settings.volume;
  const player=node('section',null,'studio-player');player.id='studio-player';player.setAttribute('aria-label',t('audio.player'));
  const controls=node('div',null,'studio-player-controls');
  function iconButton(key,icon,handler,id){const b=button(key,handler,'studio-player-button');b.removeAttribute('data-studio-key');b.textContent=icon;b.dataset.audioLabel=key;b.id=id;b.title=t(key);b.setAttribute('aria-label',t(key));return b;}
  const previous=iconButton('audio.previous','◀',()=>move(-1),'studio-audio-previous');
  const playing=iconButton('audio.play','▶',()=>play(),'studio-audio-play');
  const pausing=iconButton('audio.pause','Ⅱ',()=>pause(),'studio-audio-pause');
  const stopping=iconButton('audio.stop','■',()=>stop(),'studio-audio-stop');
  const next=iconButton('audio.next','▶|',()=>move(1),'studio-audio-next');
  const config=iconButton('audio.playback','⚙',()=>openPlayback(),'studio-audio-settings');
  controls.append(previous,playing,pausing,stopping,next,config);
  const selectors=node('div',null,'studio-player-selectors'),providerField=field('audio.provider','select'),voiceField=field('audio.voice','select');
  const provider=providerField.input,voice=voiceField.input;provider.id='studio-audio-provider';providerField.label.htmlFor=provider.id;voice.id='studio-audio-voice';voiceField.label.htmlFor=voice.id;selectors.append(providerField.label,voiceField.label);
  const status=node('p',null,'studio-player-status');status.id='studio-audio-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const progressBar=node('progress');progressBar.id='studio-audio-progress';progressBar.hidden=true;
  progressBar.setAttribute('aria-label',t('audio.playback'));
  player.append(controls,selectors,status,progressBar,media);document.body.append(player);
  const isAndroid=()=>catalog.platform==='android'||catalog.providers.some(p=>p.id==='android-native');
  const center=createVoiceCenter(common,{
    settings,save,isAndroid,providerName,explain,language:()=>language(sourceLanguage()),catalog:()=>catalog,
    stop,settle:settlePlayback,refresh:refreshVoices,openPlayback,choose:setDefault,
    preview:(v,value)=>startPlan({units:[{voice_preview:true,chosen:v,language:v.language,text:value,
      reference:t('audio.preview')+' · '+v.name}],unitIndex:0,chapters:[],chapterIndex:0}),
    playSelection:()=>play(getSelection()),
    playVerse:()=>{const current=reader.getCurrent();return startPlan({units:[unitFromVerse(current,
      reader.getSelection()||current.verses[0])],unitIndex:0,chapters:[],chapterIndex:0});}
  });
  const {speechMode,systemEngine,engineDiagnostics}=center;
  const openVoices=query=>center.open(query);
  const playback=dialog('audio.playback',{id:'studio-playback-dialog'}),scopeField=field('audio.scope','select'),speedField=field('audio.speed','range',settings.speed),volumeField=field('audio.volume','range',settings.volume),verseStart=field('audio.verseFrom','select'),verseEnd=field('audio.verseTo','select'),chapterStart=field('audio.chapterFrom','select'),chapterEnd=field('audio.chapterTo','select');
  scopeField.input.id='studio-playback-scope';speedField.input.id='studio-playback-speed';volumeField.input.id='studio-playback-volume';verseStart.input.id='studio-playback-verse-start';verseEnd.input.id='studio-playback-verse-end';chapterStart.input.id='studio-playback-chapter-start';chapterEnd.input.id='studio-playback-chapter-end';
  for(const f of [scopeField,speedField,volumeField,verseStart,verseEnd,chapterStart,chapterEnd])f.label.htmlFor=f.input.id;
  Object.assign(speedField.input,{min:'.5',max:'2',step:'.05'});Object.assign(volumeField.input,{min:'0',max:'1',step:'.05'});
  const speedValue=node('output'),volumeValue=node('output');speedField.label.append(speedValue);volumeField.label.append(volumeValue);
  const begin=button('audio.begin',()=>beginScope());begin.id='studio-playback-begin';
  playback.body.append(text('p','audio.scopeHelp','notice'),scopeField.label,verseStart.label,verseEnd.label,chapterStart.label,chapterEnd.label,speedField.label,volumeField.label);
  playback.footer.append(begin,button('audio.voices',()=>openVoices()));

  const pitchField=field('audio.pitch','range',settings.pitch),gapField=field('audio.gap','range',settings.gap);
  Object.assign(pitchField.input,{id:'studio-playback-pitch',min:'.5',max:'1.5',step:'.05'});
  Object.assign(gapField.input,{id:'studio-playback-gap',min:'0',max:'5000',step:'250'});
  pitchField.label.htmlFor=pitchField.input.id;gapField.label.htmlFor=gapField.input.id;
  const pitchValue=node('output'),gapValue=node('output');
  pitchField.label.append(pitchValue);gapField.label.append(gapValue);
  playback.body.append(pitchField.label,gapField.label);
  const profileTitle=node('h3'),unsupported=text('p','audio.pitchUnsupported','notice');
  playback.body.prepend(profileTitle);
  const extra={};
  playback.body.append(unsupported);
  for(const [key,max] of [['sentenceGap',5000],['chapterGap',30000],['sleep',720],['repeat',0]]){
    const f=field('audio.'+key,max?'number':'checkbox');
    f.input.id='studio-playback-'+key;f.label.htmlFor=f.input.id;
    if(max)Object.assign(f.input,{min:0,max,step:1});else f.label.classList.add('fbr-check');
    if(max>720)f.label.firstChild.append(' (ms)');
    f.input.addEventListener('change',()=>{
      settings[key]=max?Math.min(max,Math.max(0,Math.round(Number(f.input.value)||0))):f.input.checked;
      if(max)f.input.value=settings[key];save();if(key==='sleep'&&plan)setSleep();
    });
    playback.body.append(f.label);extra[key]=f.input;
  }
  playback.footer.append(button('audio.reset',()=>{
    stop();Object.assign(settings,defaults);delete settings.byLanguage[activeLanguage];settings.voice=null;settings.provider=null;
    save();ensureLanguageVoice();renderSelectors();fillPlayback();updateProfile();
  }));
  const resumeReading=button('audio.resumeListening',async()=>{
    const current=reader.getCurrent(),point=settings.listening[editionId(current)];
    if(!point)return;
    const dest=await reader.open({edition:editionId(current),...point,selectedVerse:point.verse});
    if(!dest||String(dest.chapter)!==String(point.chapter)||dest.book!==point.book||
       !dest.verses.some(v=>String(v.number)===String(point.verse)))throw Error(t('audio.noText'));
    scopeField.input.value='continuous';await beginScope();
  });
  resumeReading.id='studio-resume-listening';playback.footer.prepend(resumeReading);

  function save(){
    if(activeLanguage)settings.profiles[activeLanguage]=cleanProfile(settings);
    try{localStorage.setItem(STORAGE,JSON.stringify({version:1,...settings}));}catch{notify(t('common.failed'),true);}
  }
  function loadProfile(code){
    if(activeLanguage===code)return;
    const fallback=activeLanguage||Object.keys(settings.profiles).length?defaults:settings;
    Object.assign(settings,cleanProfile(settings.profiles[code]||fallback));
    activeLanguage=code;media.volume=settings.volume;
  }
  const profileFor=code=>code===activeLanguage?settings:cleanProfile(settings.profiles[code]);
  const language=canonicalSpeechLanguage;
  function providerName(id){const key='audio.provider.'+id;return t(key)===key?id:t(key);}
  function explain(error){if(error?.name==='AbortError'||error?.code==='CANCELLED')return t('common.cancelled');const key='audio.error.'+error?.code;return t(key)===key?t('audio.failed'):t(key);}
  function issue(error){
    errorText=explain(error);state='error';endSession();renderStatus();notify(errorText,true);
  }
  function describe(item){return item?.reference||t('audio.preview');}
  function clearHighlight(){document.querySelectorAll('.scripture-verse.narrating').forEach(el=>el.classList.remove('narrating'));}
  let lastHighlighted=null;
  function highlight(item){
    if(plan?.results)return;
    if(item && !item.voice_preview && item.verse!=null && item.book && item.edition_id && item!==lastHighlighted){
      settings.listening[item.edition_id]={book:item.book,chapter:item.chapter,verse:item.verse};save();
      lastHighlighted=item;
    }
    clearHighlight();if(item?.edition_id!=null&&editionId(reader.getCurrent())!==item.edition_id)return;if(item?.reference)for(const el of document.querySelectorAll('.scripture-verse'))if(el.dataset.reference===item.reference){el.classList.add('narrating');const box=el.getBoundingClientRect();if(box.top<80||box.bottom>innerHeight)el.scrollIntoView({block:'center',behavior:document.documentElement.dataset.uiReducedMotion==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}
  let producedBy=null;
  function nativeMedia(op,payload={}){
    // Start the system session from the foreground Play action even when
    // Android is still enumerating engines. Stop remains available immediately.
    if(!globalThis.FBRNative?.invoke||!isAndroid())return false;
    try{return JSON.parse(globalThis.FBRNative.invoke('media.'+op,JSON.stringify(payload))).status!=='ERROR';}
    catch{return false;}
  }
  function beginSession(){
    if(!session)session=nativeMedia('begin',{language:common.language()});
    setSleep();
  }
  function setSleep(){
    clearTimeout(sleepTimer);
    if(settings.sleep>0&&plan&&!plan.units?.[0]?.voice_preview)
      sleepTimer=setTimeout(()=>{stop();notify(t('audio.timerEnd'));},settings.sleep*60000);
  }
  function endSession(){
    clearTimeout(sleepTimer);if(session)nativeMedia('end');session=false;lastUpdate='';
  }
  function renderStatus(){
    status.textContent=state==='error'?errorText:t('audio.state.'+state,{reference:describe(currentItem)})+
      (producedBy?' · '+t('audio.producedBy',{engine:producedBy}):'');
    if(state==='idle'&&!catalogReady)status.textContent=t(player.dataset.catalog==='unavailable'?'audio.discoveryError':'audio.discovering');
    previous.disabled=!plan||preparing;next.disabled=!plan||preparing;pausing.disabled=!plan||finished;
    stopping.disabled=!plan&&!activeJob;playing.setAttribute('aria-pressed',String(!!plan&&!paused&&!finished));
    const detail={state,paused,finished,message:status.textContent,preview:!!currentItem?.voice_preview,
      results:!!plan?.results,index:plan?.unitIndex,active:!!plan,skipped:plan?.skipped||0};
    center.playbackChanged(detail);
    document.dispatchEvent(new CustomEvent('reader:narration',{detail}));
    const update={playing:!!plan&&!paused&&!finished&&state!=='error',reference:currentItem?.reference||''};
    if(session&&lastUpdate!==JSON.stringify(update)){nativeMedia('update',update);lastUpdate=JSON.stringify(update);}
  }
  function selectedVoice(){return catalog.voices.find(v=>v.provider===settings.provider&&v.id===settings.voice);}
  function sourceLanguage(){return reader.getCurrent()?.edition?.language||common.language();}
  function matchingVoices(code=language(sourceLanguage())){
    return catalog.voices.filter(v=>ready(v)&&language(v.language)===code);
  }
  function needsOffline(item){
    if(item?.voice_preview)return false;
    const ed=reader.getCatalog()?.editions.find(e=>e.id===item?.edition_id);
    return !!item?.restricted||ed?.metadata?.export_allowed===false;
  }
  function choice(code,item){
    const profile=profileFor(code);
    let values=matchingVoices(code);
    if(needsOffline(item))values=values.filter(v=>v.provider!=='android-native'||v.network_required===false);
    if(isAndroid()&&profile.speechMode==='piper')values=values.filter(v=>v.provider==='piper');
    if(isAndroid()&&profile.speechMode==='android-native')values=values.filter(v=>v.provider==='android-native'&&
      (!profile.systemEnginePackage||v.engine_package===profile.systemEnginePackage));
    return chooseDefaultVoice(values,code,settings.byLanguage[code]);
  }
  function ensureLanguageVoice(){
    const code=language(sourceLanguage()),legacy=selectedVoice();
    if(!activeLanguage&&legacy&&ready(legacy)){
      const legacyCode=language(legacy.language);
      settings.byLanguage[legacyCode]??={provider:legacy.provider,voice:legacy.id};
    }
    loadProfile(code);
    const chosen=choice(code);
    settings.provider=chosen?.provider??null;settings.voice=chosen?.id??null;
    save();
  }
  function setDefault(v){
    if(!ready(v))return;
    stop();
    const code=language(v.language);
    const profile=profileFor(code);
    profile.speechMode='auto';profile.systemEnginePackage=v.engine_package||'';
    settings.profiles[code]=cleanProfile(profile);
    settings.byLanguage[code]={provider:v.provider,voice:v.id};
    save();ensureLanguageVoice();renderSelectors();
  }
  function renderPlatform(){player.setAttribute('aria-label',t(isAndroid()?'audio.androidPlayer':'audio.player'));}
  function renderSelectors(){
    renderPlatform();
    speechMode.label.hidden=!isAndroid();systemEngine.label.hidden=!isAndroid();engineDiagnostics.hidden=!isAndroid();
    if(isAndroid()){
      options(speechMode.input,['piper','android-native','auto'].map(id=>[id,t('audio.mode.'+id)]),settings.speechMode);
      const engines=catalog.engines||[];options(systemEngine.input,[['',t('audio.deviceDefault')],...engines.map(e=>[e.engine_package||e.id,`${e.name||e.engine_package} · ${t(e.romanian_offline_available?'audio.romanianOffline':e.romanian_available?'audio.romanianAvailable':'audio.romanianMissing')}`])],settings.systemEnginePackage);
      engineDiagnostics.textContent=t('audio.engineCount',{count:engines.length});
    }
    options(provider,catalog.providers.filter(p=>p.available&&matchingVoices().some(v=>v.provider===p.id)).map(p=>[p.id,providerName(p.id)]),settings.provider);
    const candidates=matchingVoices().filter(v=>v.provider===settings.provider&&(v.provider!=='android-native'||!settings.systemEnginePackage||v.engine_package===settings.systemEnginePackage));
    options(voice,candidates.map(v=>[v.id,`${v.name} · ${v.language}${isAndroid()?' · '+t(v.network_required===true?'audio.networkVoice':v.network_required===false?'audio.offlineVoice':'audio.voiceAvailabilityUnknown'):''}`]),settings.voice);
    if(settings.voice&&!candidates.some(v=>v.id===settings.voice)){const missing=node('option',t('audio.voiceMissing'));missing.value=settings.voice;missing.disabled=true;voice.append(missing);voice.value=settings.voice;}
    provider.disabled=!provider.options.length;voice.disabled=!candidates.length;
  }
  async function refreshVoices(refresh=false){
    if(refreshPromise)return refreshPromise;
    if(!catalogReady){player.dataset.catalog='loading';renderStatus();}
    center.setRefreshing(true);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),90000);
    const pending=(async()=>{
      const incoming=await request('voices'+(refresh?'?refresh=true':''),undefined,controller.signal);
      if(!Array.isArray(incoming?.providers)||!Array.isArray(incoming?.voices))throw Error(t('audio.discoveryError'));
      catalog=incoming;
      const previousVoice=settings.voice;ensureLanguageVoice();
      if(previousVoice&&!catalog.voices.some(v=>v.id===previousVoice&&v.installed&&v.runtime_available!==false)&&settings.voice)notify(t('audio.savedVoiceUnavailable'));
      renderSelectors();catalogReady=true;player.dataset.catalog='ready';
      return catalog;
    })();
    refreshPromise=pending;
    try{return await pending;}
    catch(error){
      if(!catalogReady)player.dataset.catalog='unavailable';
      throw error;
    }finally{
      clearTimeout(timer);
      if(refreshPromise===pending)refreshPromise=null;
      center.setRefreshing(false);renderStatus();
    }
  }
  function cancelJob(){if(activeJob)request('job/cancel',{id:activeJob}).catch(()=>{});}
  let nativeStop=Promise.resolve(),advanceTimer=null;
  function clearClip(){clearTimeout(advanceTimer);advanceTimer=null;progressBar.hidden=true;media.pause();media.removeAttribute('src');media.load();if(isAndroid()&&catalog.native_playback)nativeStop=nativeStop.catch(()=>{}).then(()=>request('playback/stop',{})).catch(()=>{});clearHighlight();}
  let pendingResume=false;
  function stop(){
    epoch++;cancelJob();endSession();plan=null;paused=false;finished=false;preparing=false;generating=false;
    pendingResume=false;waitingForNext=false;currentItem=null;producedBy=null;clearClip();state='idle';renderStatus();
  }
  function finish(){
    epoch++;cancelJob();endSession();clearClip();finished=true;generating=false;preparing=false;
    paused=false;waitingForNext=false;state='finished';renderStatus();
    if(plan?.skipped)notify(t('audio.skipped',{count:plan.skipped}));
  }
  function pause(){
    if(!plan||paused||finished)return;
    paused=true;clearTimeout(advanceTimer);advanceTimer=null;media.pause();
    if(isAndroid()&&catalog.native_playback&&!waitingForNext){
      // A pending synthesis must not start a new native player after the user paused.
      if(generating||preparing){
        epoch++;cancelJob();pendingResume=true;preparing=false;generating=false;clearClip();
      }else request('playback/pause',{}).catch(issue);
    }
    state=generating?'pausedPending':'paused';renderStatus();
  }
  async function resume(){
    if(!plan||finished)return;
    paused=false;
    if(state==='error'){beginSession();return schedule();}
    if(pendingResume){pendingResume=false;return schedule();}
    if(waitingForNext){afterClip();renderStatus();return;}
    if(generating||preparing){state='generating';renderStatus();return;}
    if(isAndroid()&&catalog.native_playback){
      await request('playback/resume',{volume:profileFor(language(currentItem?.language)).volume});
      state='playing';renderStatus();return;
    }
    if(media.getAttribute('src')&&!media.ended){
      try{await media.play();state='playing';highlight(currentItem);}catch{paused=true;state='ready';}
      renderStatus();
    }
  }
  function editionId(current){return current?.edition?.id??current?.edition_id??null;}
  function labels(book){return Array.isArray(book?.chapter_labels)?book.chapter_labels.slice():Array.isArray(book?.chapters)?book.chapters.map((_,index)=>index+1):[];}
  function unitFromVerse(current,v){return{text:v.text,reference:v.reference,edition_id:editionId(current),language:current.edition?.language,book:typeof current.book==='object'?current.book.id:current.book,chapter:current.chapter,verse:v.number??v.nativeVerseStart};}
  function selectionUnits(selection){
    if(!selection||!Array.isArray(selection.blocks)||!selection.blocks.length)throw Error(t('audio.noSelection'));
    return selection.blocks.map(block=>({text:block.text??block.selected_text,reference:block.reference??selection.reference,edition_id:block.edition_id??selection.edition_id,language:block.language||selection.language||sourceLanguage(),voice_preview:!!block.voice_preview,book:block.book??selection.book,chapter:block.chapter??selection.chapter,verse:block.verse_start??null}));
  }
  async function ensureUnits(token){
    if(plan.results){
      const p=plan;preparing=true;state='generating';renderStatus();
      let direction=p.direction||1;
      p.direction=1;
      while(p.unitIndex>=p.start&&p.unitIndex<=p.until){
        const index=p.unitIndex,item=await p.getItem(index);
        if(token!==epoch||p!==plan)return;
        if(!item)throw Error(t('audio.noText'));
        if(!p.skip||choice(language(item.language),item)){
          p.item=item;p.playable=index;preparing=false;renderStatus();return;
        }
        p.skipped++;p.unitIndex+=direction;
        if(p.unitIndex<p.start&&p.playable!=null){
          // No earlier playable passage. Return to the first one.
          p.unitIndex=p.playable;direction=1;
        }
        if(p.skipped%40===0)await new Promise(r=>setTimeout(r,0));
      }
      if(p.playable!=null)p.unitIndex=p.playable;
      finish();return;
    }
    if(plan.units)return;
    const thisPlan=plan,chapter=thisPlan.chapters[thisPlan.chapterIndex],current=reader.getCurrent();preparing=true;state='generating';renderStatus();
    let data;
    if(editionId(current)===thisPlan.edition&&String(current.book)===String(thisPlan.book)&&String(current.chapter)===String(chapter))data=current;
    else if(thisPlan.followReader)data=await reader.open({edition:thisPlan.edition,book:thisPlan.book,chapter,verse:null,selectedVerse:null});
    else data=await request(`/api/reader/chapter?edition=${encodeURIComponent(thisPlan.edition)}&book=${encodeURIComponent(thisPlan.book)}&chapter=${encodeURIComponent(chapter)}`);
    if(token!==epoch||thisPlan!==plan)return;
    if(!data?.verses?.length)throw Error(t('audio.noText'));
    const context={...data,book:typeof data.book==='object'?data.book.id:data.book};thisPlan.units=data.verses.filter(v=>v.text.trim()).map(v=>unitFromVerse(context,v));
    if(thisPlan.unitIndex===-1)thisPlan.unitIndex=thisPlan.units.length-1;preparing=false;renderStatus();
  }
  function schedule(){
    waitingForNext=false;
    const token=++epoch;cancelJob();clearClip();producedBy=null;generating=true;state=paused?'pausedPending':'generating';renderStatus();
    serial=serial.catch(()=>{}).then(async()=>{
      if(token!==epoch||!plan)return;
      let jobId=null;
      try{
        const initializing=!catalogReady;
        if(initializing||refreshPromise)await refreshVoices();
        await nativeStop;
        if(token!==epoch||!plan)return;
        if(initializing)setSleep();
        await ensureUnits(token);if(token!==epoch||!plan)return;
        const item=plan.results?plan.item:plan.units[plan.unitIndex];
        if(typeof item?.text!=='string'||!item.text.trim())throw Error(t('audio.noText'));
        if(item.text.length>25000)throw Error(t('audio.textTooLong'));
        currentItem=item;
        const code=language(item.language||sourceLanguage()),profile=profileFor(code);
        const selected=item.chosen||choice(code,item);
        if(!selected||!ready(selected)||language(selected.language)!==code)
          throw Object.assign(Error(),{code:code==='ro'?'NO_ROMANIAN_VOICE':'NO_COMPATIBLE_VOICE'});
        const native=isAndroid()&&catalog.native_playback===true;
        const utterance=item.spokenReference?item.spokenReference+'. '+item.text:item.text;
        plan.parts=utteranceParts(utterance,code,profile.sentenceGap,native);
        if(!plan.parts[plan.part])plan.part=0;
        if(native&&paused){pendingResume=true;state='paused';renderStatus();return;}
        const initial=await request(native?'audio/narrate':'audio/synthesize',{
          provider:selected.provider,voice:selected.id,text:plan.parts[plan.part],speed:profile.speed,
          volume:profile.volume,expected_language:code,
          ...(['windows-media','espeak-ng','android-native'].includes(selected.provider)?{pitch:profile.pitch}:{}),
          ...(isAndroid()?{speech_mode:item.voice_preview?'selected':profile.speechMode,offline_only:needsOffline(item),
            engine_package:selected.engine_package||profile.systemEnginePackage||undefined}:{})
        });jobId=initial.id;
        if(token!==epoch){await request('job/cancel',{id:jobId}).catch(()=>{});await waitJob(initial).catch(()=>{});return;}
        activeJob=jobId;state=paused?'pausedPending':'generating';renderStatus();
        const result=await waitJob(initial,{onProgress:progress=>{if(!native||token!==epoch)return;if(['playing','completed'].includes(progress.phase)&&progress.provider)producedBy=providerName(progress.provider)+(progress.voice_name?' · '+progress.voice_name:'');if(progress.phase==='recovering'){generating=true;state='recovering';}else if(paused)state='paused';else if(progress.phase==='playing'){progressBar.hidden=false;progressBar.max=Math.max(1,progress.duration_ms||1);progressBar.value=progress.position_ms||0;generating=false;state='playing';highlight(item);}else if(progress.phase==='paused')state='paused';else if(progress.phase==='preparing'||progress.phase==='synthesizing')state='generating';renderStatus();}});
        if(token!==epoch||!plan)return;
        const actual=catalog.voices.find(v=>v.provider===result.provider&&v.id===result.voice)||selected;
        settings.used[voiceKey(actual)]=Date.now();save();
        if(native){
          if(result.narration_completed!==true)throw Object.assign(Error(),{code:'AUDIO_PLAYBACK_FAILED'});
          producedBy=providerName(result.provider)+(result.voice_name?' · '+result.voice_name:'');generating=false;preparing=false;clearHighlight();
          if(result.fallback_used)notify(t('audio.recovered',{engine:producedBy}));
          if(token===epoch&&plan)afterClip();return;
        }
        const url=result.download_url||('/api/studio/audio/file?id='+encodeURIComponent(result.artifact_id));if(!url.startsWith('/api/studio/audio/file?id='))throw Error(t('audio.failed'));
        producedBy=providerName(selected.provider)+' · '+selected.name;
        media.src=url;media.volume=profile.volume;clipEpoch=token;generating=false;preparing=false;
        if(paused){state='paused';renderStatus();return;}
        try{await media.play();if(token===epoch){state='playing';highlight(item);}}catch{if(token===epoch){paused=true;state='ready';}}
        renderStatus();
      }catch(error){if(token===epoch){generating=false;preparing=false;paused=true;clearHighlight();issue(error);}}
      finally{if(activeJob===jobId)activeJob=null;if(token===epoch){generating=false;preparing=false;renderStatus();}}
    });
    return serial;
  }
  async function startPlan(value){
    stop();plan={part:0,skipped:0,...value};paused=false;finished=false;beginSession();await schedule();
  }
  async function playResults({getItem,total,start=0,single=false,skip=false,repeat=false}){
    if(!Number.isSafeInteger(total)||start<0||start>=total)throw Error(t('audio.noText'));
    return startPlan({results:true,getItem,unitIndex:start,start,until:single?start:total-1,skip,repeat,chapters:[],chapterIndex:0});
  }
  function restart(){
    if(!plan)return;
    plan.unitIndex=plan.start||0;plan.chapterIndex=plan.part=0;plan.skipped=0;
    if(plan.chapters.length>1)plan.units=null;
    paused=false;finished=false;if(!session)beginSession();return schedule();
  }
  async function play(selection=null){
    if(selection==null&&plan)return finished?restart():resume();
    const units=selectionUnits(selection||getSelection());
    await startPlan({units,unitIndex:0,chapters:[],chapterIndex:0,followReader:false});
  }
  async function move(direction,automatic=false){
    if(!plan||preparing)return;
    const index=plan.unitIndex+direction;
    const repeat=plan.results?plan.repeat:settings.repeat&&!plan.continuous&&!currentItem?.voice_preview;
    if(plan.results&&index>=plan.start&&index<=plan.until){
      plan.direction=direction;plan.unitIndex=index;
    }
    else if(plan.units&&index>=0&&index<plan.units.length)plan.unitIndex=index;
    else if(direction>0&&plan.continuous&&plan.chapterIndex===plan.chapters.length-1&&reader.getCurrent()?.next){
      const nextChapter=reader.getCurrent().next;
      plan.book=nextChapter.book;plan.chapters=[nextChapter.chapter];plan.chapterIndex=0;plan.unitIndex=0;plan.units=null;
    }else if(plan.chapters.length&&plan.chapterIndex+direction>=0&&plan.chapterIndex+direction<plan.chapters.length){
      plan.chapterIndex+=direction;plan.units=null;plan.unitIndex=direction<0?-1:0;
    }else{
      if(direction>0){if(automatic&&repeat)return restart();finish();}
      return;
    }
    if(finished||state==='error')beginSession();
    plan.part=0;finished=false;await schedule();
  }
  let waitingForNext=false;
  function afterClip(){
    if(!plan)return;
    waitingForNext=true;
    clearHighlight();const token=epoch;clearTimeout(advanceTimer);
    const sentence=plan.part+1<plan.parts.length;
    const chapter=!sentence&&plan.chapters.length&&plan.unitIndex===plan.units.length-1;
    const profile=profileFor(language(currentItem.language||sourceLanguage()));
    const delay=sentence?profile.sentenceGap:chapter&&profile.chapterGap?profile.chapterGap:profile.gap;
    const advance=()=>{
      advanceTimer=null;
      if(token!==epoch||!plan||paused)return;
      if(sentence){plan.part++;schedule();}else move(1,true).catch(issue);
    };
    if(delay)advanceTimer=setTimeout(advance,delay);
    else queueMicrotask(advance);
  }
  media.addEventListener('ended',()=>{if(plan&&clipEpoch===epoch)afterClip();});
  media.addEventListener('error',()=>{if(plan&&media.getAttribute('src')){paused=true;clearHighlight();issue(Error());}});
  provider.addEventListener('change',()=>{stop();settings.provider=provider.value;if(isAndroid())settings.speechMode=provider.value==='android-native'?'android-native':provider.value==='piper'?'piper':'auto';const values=matchingVoices().filter(v=>v.provider===provider.value);
    const chosen=chooseDefaultVoice(values,sourceLanguage());settings.voice=chosen?.id??null;settings.systemEnginePackage=chosen?.engine_package||'';rememberChoice();renderSelectors();});
  voice.addEventListener('change',()=>{stop();settings.voice=voice.value;const chosen=selectedVoice();
    if(chosen?.provider==='android-native'&&chosen.network_required!==false&&!confirm(t('audio.networkConfirm'))){ensureLanguageVoice();renderSelectors();return;}
    if(chosen?.engine_package)settings.systemEnginePackage=chosen.engine_package;rememberChoice();});
  function rememberChoice(){
    if(settings.voice)settings.byLanguage[language(sourceLanguage())]={provider:settings.provider,voice:settings.voice};
    save();
  }
  speechMode.input.addEventListener('change',()=>{stop();settings.speechMode=speechMode.input.value;ensureLanguageVoice();renderSelectors();center.render();});
  systemEngine.input.addEventListener('change',async()=>{stop();settings.systemEnginePackage=systemEngine.input.value;save();if(settings.systemEnginePackage)await request('speech/engine',{engine_package:settings.systemEnginePackage});await refreshVoices(true);});
  document.addEventListener('reader:chapter',()=>{
    const current=reader.getCurrent();
    const source=currentItem||plan?.units?.[plan.unitIndex];
    const edition=plan?.edition??source?.edition_id;
    const book=plan?.book??source?.book;
    const chapter=plan?.chapters?.[plan.chapterIndex]??source?.chapter;
    if(plan&&!plan.results&&((edition&&edition!==editionId(current))||(book&&book!==current?.book)||
      (chapter!=null&&String(chapter)!==String(current?.chapter))))stop();
    if(!catalogReady)return;
    ensureLanguageVoice();renderSelectors();
    if(state==='playing'&&!waitingForNext)highlight(currentItem);
  });

  function renderScopes(){options(scopeField.input,['selection','verse','range','chapter','chapterrange','book','continuous'].map(v=>[v,t('audio.scope.'+v)]),settings.scope);}
  function showScope(){const value=scopeField.input.value;verseStart.label.hidden=value!=='range';verseEnd.label.hidden=value!=='range';chapterStart.label.hidden=value!=='chapterrange';chapterEnd.label.hidden=value!=='chapterrange';}
  function fillPlayback(){
    const current=reader.getCurrent();if(!current)return;
    renderScopes();const verses=current.verses||[],selected=reader.getSelection(),index=verses.findIndex(v=>v.reference===selected?.reference),start=Math.max(0,index);
    options(verseStart.input,verses.map((v,i)=>[i,v.reference||String(v.label??v.number)]),start);options(verseEnd.input,verses.map((v,i)=>[i,v.reference||String(v.label??v.number)]),start);
    const book=(reader.getCatalog()?.books||[]).find(b=>b.id===current.book),chapters=labels(book);options(chapterStart.input,chapters.map((v,i)=>[i,String(v)]),Math.max(0,chapters.findIndex(v=>String(v)===String(current.chapter))));options(chapterEnd.input,chapters.map((v,i)=>[i,String(v)]),chapters.length-1);
    speedField.input.value=settings.speed;volumeField.input.value=settings.volume;speedValue.textContent=settings.speed.toFixed(2)+'×';volumeValue.textContent=Math.round(settings.volume*100)+'%';showScope();
  }
  async function openPlayback(){
    if(!catalogReady)await refreshVoices();
    const saved=settings.listening[editionId(reader.getCurrent())];
    resumeReading.hidden=!saved;
    if(saved)resumeReading.textContent=t('audio.resumeListening')+' · '+[saved.book,saved.chapter,saved.verse].join('.');
    updateProfile();
    selectionSnapshot=getSelection();fillPlayback();playback.open();}
  function updateProfile(){
    profileTitle.textContent=t('audio.settingsFor',{language:localName(activeLanguage,'language',common.language())});
    for(const [key,input] of Object.entries(extra))if(key==='repeat')input.checked=settings[key];else input.value=settings[key];
    pitchField.input.value=settings.pitch;gapField.input.value=settings.gap;
    pitchField.label.hidden=!['windows-media','espeak-ng','android-native'].includes(settings.provider)||(isAndroid()&&settings.provider==='espeak-ng');
    pitchValue.textContent=settings.pitch.toFixed(2)+'×';gapValue.textContent=settings.gap+' ms';
    unsupported.hidden=!pitchField.label.hidden;
  }
  async function beginScope(){
    const current=reader.getCurrent();if(!current)throw Error(t('audio.noText'));const scope=scopeField.input.value;settings.scope=scope;save();let value;
    if(scope==='selection')value={units:selectionUnits(selectionSnapshot||getSelection()),unitIndex:0,chapters:[],chapterIndex:0,followReader:false};
    else if(scope==='verse'){const v=reader.getSelection()||current.verses[0];value={units:[unitFromVerse(current,v)],unitIndex:0,chapters:[],chapterIndex:0,followReader:false};}
    else if(scope==='range'){const from=Number(verseStart.input.value),to=Number(verseEnd.input.value);if(to<from)throw Error(t('audio.invalidRange'));value={units:current.verses.slice(from,to+1).map(v=>unitFromVerse(current,v)),unitIndex:0,chapters:[],chapterIndex:0,followReader:false};}
    else if(scope==='continuous'){
      const units=current.verses.filter(v=>v.text.trim()).map(v=>unitFromVerse(current,v));
      const position=reader.getSelection()?.number??reader.getPosition()?.verse;
      const unitIndex=Math.max(0,units.findIndex(v=>String(v.verse)===String(position)));
      value={edition:editionId(current),book:current.book,chapters:[current.chapter],chapterIndex:0,unitIndex,units,followReader:true,continuous:true};
    }
    else if(scope==='chapter')value={units:current.verses.filter(v=>v.text.trim()).map(v=>unitFromVerse(current,v)),unitIndex:0,chapters:[],chapterIndex:0,followReader:false};
    else{const book=(reader.getCatalog()?.books||[]).find(b=>b.id===current.book),all=labels(book);const from=scope==='book'?0:Number(chapterStart.input.value),to=scope==='book'?all.length-1:Number(chapterEnd.input.value);if(!all.length||to<from)throw Error(t('audio.invalidRange'));value={edition:editionId(current),book:current.book,chapters:all.slice(from,to+1),chapterIndex:0,unitIndex:0,units:null,followReader:true};}
    playback.close();await startPlan(value);
  }
  scopeField.input.addEventListener('change',showScope);
  gapField.input.addEventListener('input',()=>{settings.gap=Number(gapField.input.value);gapValue.textContent=settings.gap+' ms';save();});
  pitchField.input.addEventListener('input',()=>{settings.pitch=Number(pitchField.input.value);pitchValue.textContent=settings.pitch.toFixed(2)+'×';save();});
  pitchField.input.addEventListener('change',()=>{if(plan)schedule();});
  speedField.input.addEventListener('input',()=>{settings.speed=Number(speedField.input.value);speedValue.textContent=settings.speed.toFixed(2)+'×';save();});
  speedField.input.addEventListener('change',()=>{if(plan)schedule();});
  volumeField.input.addEventListener('input',()=>{settings.volume=Number(volumeField.input.value);media.volume=settings.volume;if(isAndroid()&&catalog.native_playback)request('playback/volume',{volume:settings.volume}).catch(()=>{});volumeValue.textContent=Math.round(settings.volume*100)+'%';save();});

  async function settlePlayback(){stop();await serial.catch(()=>{});}
  common.subscribe(()=>{
    for(const element of player.querySelectorAll('[data-audio-label]')){
      element.title=t(element.dataset.audioLabel);element.setAttribute('aria-label',t(element.dataset.audioLabel));
    }
    renderSelectors();renderStatus();const old=scopeField.input.value;renderScopes();scopeField.input.value=old;
  });
  document.addEventListener('fbr-transport',event=>{
    if(!plan)return;
    const handler={play:resume,pause,stop,next:()=>move(1),previous:()=>move(-1)}[event.detail];
    if(handler)Promise.resolve(handler()).catch(issue);
  });
  document.addEventListener('fbr-low-memory',()=>{if(!plan||paused)stop();});
  window.addEventListener('pagehide',stop);
  renderScopes();renderSelectors();renderStatus();
  // Reading and local search must remain independent of model hashing, the OS
  // speech service and its initialization time. Playback joins the same request.
  void refreshVoices().catch(()=>{ /* The player shows a localized retry hint. */ });
  return{openVoices,openPlayback,play,playResults,pause,resume,stop,refreshVoices,next:()=>move(1),previous:()=>move(-1),getState:()=>({state,results:!!plan?.results,index:plan?.unitIndex,finished,provider:settings.provider,voice:settings.voice,speechMode:settings.speechMode,systemEnginePackage:settings.systemEnginePackage,producedBy,speed:settings.speed,volume:settings.volume,paused,generating,activeJob,reference:currentItem?.reference||null,scope:settings.scope}),destroy(){stop();player.remove();center.destroy();playback.element.remove();}};
}
export default createAudioStudio;
