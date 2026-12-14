/** Offline narration: one cancellable synthesis job, one source unit at a time. */
export function canonicalSpeechLanguage(value){const code=String(value||'').replaceAll('_','-').toLowerCase().split('-')[0];return ['ron','rum','ro'].includes(code)?'ro':['deu','ger','de'].includes(code)?'de':['eng','en'].includes(code)?'en':code;}
export function chooseDefaultVoice(voices,sourceLanguage,stored=null,strictLanguage=false){
  const source=canonicalSpeechLanguage(sourceLanguage);
  const actual=voices.filter(v=>v.installed&&v.runtime_available!==false&&(!strictLanguage||canonicalSpeechLanguage(v.language)===source));
  const saved=actual.find(v=>v.provider===stored?.provider&&v.id===stored?.voice);if(saved)return saved;
  const lang=canonicalSpeechLanguage(sourceLanguage),matching=actual.filter(v=>canonicalSpeechLanguage(v.language)===lang);
  const david=(items,provider)=>items.find(v=>v.provider===provider&&v.name.toLowerCase().includes('david'));
  return matching.find(v=>v.provider==='piper')||matching.find(v=>v.provider==='android-native'&&v.network_required===false)||david(matching,'windows-sapi')||david(matching,'windows-media')||matching.find(v=>v.provider==='windows-sapi')||matching.find(v=>v.provider==='windows-media')||matching.find(v=>v.provider==='espeak-ng'&&v.id===(lang==='en'?'en-us':lang))||matching.find(v=>v.provider==='espeak-ng'&&v.id===lang)||matching[0]||david(actual,'windows-sapi')||david(actual,'windows-media')||actual[0]||null;
}
export async function createAudioStudio(common,{reader,getSelection}){
  await common.namespace('audio');
  const {t,node,text,button,field,options,dialog,request,waitJob,notify}=common;
  const STORAGE='free-bible-reader.audio.v1';
  let catalog={voices:[],providers:[]},settings={provider:null,voice:null,speed:1,volume:1,scope:'selection',speechMode:'auto',systemEnginePackage:'',byLanguage:{},listening:{},pitch:1,gap:0};
  try{const saved=JSON.parse(localStorage.getItem(STORAGE)||'null');if(saved?.version===1){for(const k of ['provider','voice','scope','speechMode','systemEnginePackage'])if(typeof saved[k]==='string')settings[k]=saved[k];for(const key of ['listening','byLanguage'])if(saved[key]&&typeof saved[key]==='object'&&!Array.isArray(saved[key]))settings[key]=saved[key];if(Number.isFinite(saved.pitch)&&saved.pitch>=.5&&saved.pitch<=1.5)settings.pitch=saved.pitch;if(Number.isInteger(saved.gap)&&saved.gap>=0&&saved.gap<=5000)settings.gap=saved.gap;if(Number.isFinite(saved.speed)&&saved.speed>=.5&&saved.speed<=2)settings.speed=saved.speed;if(Number.isFinite(saved.volume)&&saved.volume>=0&&saved.volume<=1)settings.volume=saved.volume;}}catch{}
  if(!['auto','piper','android-native'].includes(settings.speechMode))settings.speechMode='auto';
  let plan=null,epoch=0,clipEpoch=0,activeJob=null,serial=Promise.resolve(),paused=false,preparing=false,generating=false,finished=false,currentItem=null,managerJob=null,managerAbort=null,managerBusy=false,refreshingVoices=false,refreshPromise=null,selectionSnapshot=null,state='idle';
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
  const voicesDialog=dialog('audio.voices',{id:'studio-voices-dialog',wide:true});
  const speechMode=field('audio.speechMode','select'),systemEngine=field('audio.systemEngine','select'),engineDiagnostics=node('p',null,'notice');
  speechMode.input.id='studio-speech-mode';systemEngine.input.id='studio-system-engine';engineDiagnostics.id='studio-engine-diagnostics';
  const voiceFilter=field('audio.filter','search'),previewField=field('audio.previewText','textarea',t('audio.sampleRo'));
  voiceFilter.input.id='studio-voice-filter';voiceFilter.label.htmlFor=voiceFilter.input.id;previewField.input.id='studio-voice-preview-text';previewField.label.htmlFor=previewField.input.id;previewField.input.maxLength=2000;
  const voiceList=node('div',null,'studio-voice-list');voiceList.id='studio-voice-list';
  const managerStatus=node('p');managerStatus.id='studio-voice-status';managerStatus.setAttribute('role','status');
  const managerProgress=node('progress');managerProgress.id='studio-voice-progress';managerProgress.hidden=true;managerProgress.setAttribute('aria-label',t('audio.downloadProgress'));
  const managerCancel=button('common.cancel',()=>{managerAbort?.abort();if(managerJob)request('job/cancel',{id:managerJob}).catch(()=>{});});managerCancel.id='studio-voice-job-cancel';managerCancel.hidden=true;
  const isAndroid=()=>catalog.platform==='android'||catalog.providers.some(p=>p.id==='android-native');
  const windows=button('audio.windowsSettings',()=>request(isAndroid()?'android-voices':'windows-voices').then(()=>notify(t(isAndroid()?'audio.androidOpened':'audio.windowsOpened'))));windows.id='studio-windows-voices';
  const voicesHelp=text('p','audio.voicesHelp','notice');
  voicesDialog.body.append(voicesHelp,speechMode.label,systemEngine.label,engineDiagnostics,voiceFilter.label,previewField.label,managerStatus,managerProgress,managerCancel,voiceList);
  const previewStop=button('audio.stop',()=>stop());previewStop.id='studio-voice-preview-stop';
  voicesDialog.footer.append(previewStop,button('audio.refresh',()=>refreshVoices(true)),windows,text('small','audio.closeCancels'));
  voicesDialog.onClose(()=>managerAbort?.abort());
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
  const resumeReading=button('audio.resumeListening',async()=>{
    const current=reader.getCurrent(),point=settings.listening[editionId(current)];
    if(!point)return;
    const dest=await reader.open({edition:editionId(current),...point,selectedVerse:point.verse});
    if(!dest||String(dest.chapter)!==String(point.chapter)||dest.book!==point.book||
       !dest.verses.some(v=>String(v.number)===String(point.verse)))throw Error(t('audio.noText'));
    scopeField.input.value='continuous';await beginScope();
  });
  resumeReading.id='studio-resume-listening';playback.footer.prepend(resumeReading);

  function save(){try{localStorage.setItem(STORAGE,JSON.stringify({version:1,...settings}));}catch{}}
  const language=canonicalSpeechLanguage;
  function providerName(id){const key='audio.provider.'+id;return t(key)===key?id:t(key);}
  function explain(error){if(error?.name==='AbortError'||error?.code==='CANCELLED')return t('common.cancelled');const key='audio.error.'+error?.code;return t(key)===key?t('audio.failed'):t(key);}
  function issue(error){state='error';renderStatus();notify(explain(error),true);}
  function describe(item){return item?.reference||t('audio.preview');}
  function clearHighlight(){document.querySelectorAll('.scripture-verse.narrating').forEach(el=>el.classList.remove('narrating'));}
  let lastHighlighted=null;
  function highlight(item){
    if(item && !item.voice_preview && item.verse!=null && item.book && item.edition_id && item!==lastHighlighted){
      settings.listening[item.edition_id]={book:item.book,chapter:item.chapter,verse:item.verse};save();
      lastHighlighted=item;
    }
    clearHighlight();if(item?.edition_id!=null&&editionId(reader.getCurrent())!==item.edition_id)return;if(item?.reference)for(const el of document.querySelectorAll('.scripture-verse'))if(el.dataset.reference===item.reference){el.classList.add('narrating');const box=el.getBoundingClientRect();if(box.top<80||box.bottom>innerHeight)el.scrollIntoView({block:'center',behavior:document.documentElement.dataset.uiReducedMotion==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}
  let producedBy=null;
  function renderStatus(){status.textContent=t('audio.state.'+state,{reference:describe(currentItem)})+(producedBy?' · '+t('audio.producedBy',{engine:producedBy}):'');previous.disabled=!plan||preparing;next.disabled=!plan||preparing;pausing.disabled=!plan;stopping.disabled=!plan&&!activeJob;playing.setAttribute('aria-pressed',String(!!plan&&!paused&&!finished));}
  function selectedVoice(){return catalog.voices.find(v=>v.provider===settings.provider&&v.id===settings.voice);}
  function sourceLanguage(){return reader.getCurrent()?.edition?.language||common.language();}
  function matchingVoices(){return catalog.voices.filter(v=>v.installed&&v.runtime_available!==false&&(!isAndroid()||language(v.language)===language(sourceLanguage())));}
  function ensureLanguageVoice(){
    if(!isAndroid()){
      const code=language(sourceLanguage());
      const legacy=selectedVoice();
      const preferred=settings.byLanguage[code]||(legacy&&language(legacy.language)===code?{provider:legacy.provider,voice:legacy.id}:null);
      const chosen=chooseDefaultVoice(catalog.voices,code,preferred, !settings.byLanguage[code]);
      settings.provider=chosen?.provider??null;settings.voice=chosen?.id??null;
      return;
    }
    let values=matchingVoices();if(settings.speechMode==='piper')values=values.filter(v=>v.provider==='piper');
    if(settings.speechMode==='android-native')values=values.filter(v=>v.provider==='android-native'&&(!settings.systemEnginePackage||v.engine_package===settings.systemEnginePackage));
    const currentVoice=values.find(v=>v.provider===settings.provider&&v.id===settings.voice);
    const preferred=currentVoice?{provider:settings.provider,voice:settings.voice}:settings.byLanguage[language(sourceLanguage())];
    const chosen=chooseDefaultVoice(values,sourceLanguage(),preferred,true);
    if(chosen){settings.provider=chosen.provider;settings.voice=chosen.id;if(chosen.provider==='android-native')settings.systemEnginePackage=chosen.engine_package||'';}
    else{settings.provider=settings.speechMode==='android-native'?'android-native':settings.speechMode==='piper'?'piper':null;settings.voice=null;}
    save();
  }
  function renderPlatform(){const key=isAndroid()?'audio.androidSettings':'audio.windowsSettings';windows.dataset.studioKey=key;windows.textContent=t(key);voicesHelp.dataset.studioKey=isAndroid()?'audio.androidVoicesHelp':'audio.voicesHelp';voicesHelp.textContent=t(voicesHelp.dataset.studioKey);player.setAttribute('aria-label',t(isAndroid()?'audio.androidPlayer':'audio.player'));}
  function renderSelectors(){
    renderPlatform();
    speechMode.label.hidden=!isAndroid();systemEngine.label.hidden=!isAndroid();engineDiagnostics.hidden=!isAndroid();
    if(isAndroid()){
      options(speechMode.input,['piper','android-native','auto'].map(id=>[id,t('audio.mode.'+id)]),settings.speechMode);
      const engines=catalog.engines||[];options(systemEngine.input,[['',t('audio.deviceDefault')],...engines.map(e=>[e.engine_package||e.id,`${e.name||e.engine_package} · ${t(e.romanian_offline_available?'audio.romanianOffline':e.romanian_available?'audio.romanianAvailable':'audio.romanianMissing')}`])],settings.systemEnginePackage);
      engineDiagnostics.textContent=t('audio.engineCount',{count:engines.length});
    }
    options(provider,catalog.providers.filter(p=>p.available).map(p=>[p.id,providerName(p.id)]),settings.provider);
    const candidates=matchingVoices().filter(v=>v.provider===settings.provider&&(v.provider!=='android-native'||!settings.systemEnginePackage||v.engine_package===settings.systemEnginePackage));
    options(voice,candidates.map(v=>[v.id,`${v.name} · ${v.language}${isAndroid()?' · '+t(v.network_required===true?'audio.networkVoice':v.network_required===false?'audio.offlineVoice':'audio.voiceAvailabilityUnknown'):''}`]),settings.voice);
    if(settings.voice&&!candidates.some(v=>v.id===settings.voice)){const missing=node('option',t('audio.voiceMissing'));missing.value=settings.voice;missing.disabled=true;voice.append(missing);voice.value=settings.voice;}
    provider.disabled=!catalog.providers.some(p=>p.available);voice.disabled=!candidates.length;
  }
  async function refreshVoices(refresh=false){
    if(refreshPromise)return refreshPromise;
    refreshingVoices=true;renderVoices();
    const pending=(async()=>{catalog=await request('voices'+(refresh?'?refresh=true':''));
    const previousVoice=settings.voice;ensureLanguageVoice();
    if(previousVoice&&!catalog.voices.some(v=>v.id===previousVoice&&v.installed&&v.runtime_available!==false)&&settings.voice)notify(t('audio.savedVoiceUnavailable'));
    renderSelectors();return catalog;})();
    refreshPromise=pending;
    try{return await pending;}finally{if(refreshPromise===pending)refreshPromise=null;refreshingVoices=false;renderVoices();}
  }
  function cancelJob(){if(activeJob)request('job/cancel',{id:activeJob}).catch(()=>{});}
  let nativeStop=Promise.resolve(),advanceTimer=null;
  function clearClip(){clearTimeout(advanceTimer);advanceTimer=null;progressBar.hidden=true;media.pause();media.removeAttribute('src');media.load();if(isAndroid()&&catalog.native_playback)nativeStop=nativeStop.catch(()=>{}).then(()=>request('playback/stop',{})).catch(()=>{});clearHighlight();}
  function stop(){epoch++;cancelJob();plan=null;paused=false;finished=false;preparing=false;generating=false;currentItem=null;producedBy=null;clearClip();state='idle';renderStatus();}
  function pause(){paused=true;if(advanceTimer!==null){clearTimeout(advanceTimer);advanceTimer=null;}media.pause();if(isAndroid()&&catalog.native_playback)request('playback/pause',{}).catch(issue);state=generating?'pausedPending':'paused';renderStatus();}
  async function resume(){paused=false;if(waitingForNext){afterClip();return;}if(isAndroid()&&catalog.native_playback){await request('playback/resume',{volume:settings.volume});state=generating?'generating':'playing';renderStatus();return;}if(generating||preparing){state='generating';renderStatus();return;}if(media.getAttribute('src')&&!media.ended){try{await media.play();state='playing';highlight(currentItem);}catch{paused=true;state='ready';}renderStatus();}}
  function editionId(current){return current?.edition?.id??current?.edition_id??null;}
  function labels(book){return Array.isArray(book?.chapter_labels)?book.chapter_labels.slice():Array.isArray(book?.chapters)?book.chapters.map((_,index)=>index+1):[];}
  function unitFromVerse(current,v){return{text:v.text,reference:v.reference,edition_id:editionId(current),language:current.edition?.language,book:typeof current.book==='object'?current.book.id:current.book,chapter:current.chapter,verse:v.number??v.nativeVerseStart};}
  function selectionUnits(selection){
    if(!selection||!Array.isArray(selection.blocks)||!selection.blocks.length)throw Error(t('audio.noSelection'));
    return selection.blocks.map(block=>({text:block.text??block.selected_text,reference:block.reference??selection.reference,edition_id:block.edition_id??selection.edition_id,language:block.language||selection.language||sourceLanguage(),voice_preview:!!block.voice_preview,book:block.book??selection.book,chapter:block.chapter??selection.chapter,verse:block.verse_start??null}));
  }
  async function ensureUnits(token){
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
        if(refreshPromise)await refreshPromise;
        await nativeStop;
        if(token!==epoch||!plan)return;
        await ensureUnits(token);if(token!==epoch||!plan)return;
        const item=plan.units[plan.unitIndex];if(typeof item?.text!=='string'||!item.text.trim())throw Error(t('audio.noText'));if(item.text.length>25000)throw Error(t('audio.textTooLong'));
        currentItem=item;if(!item.voice_preview){ensureLanguageVoice();renderSelectors();}
        const selected=selectedVoice();if(!selected?.installed||selected.runtime_available===false)throw Object.assign(Error(),{code:isAndroid()&&language(item.language)==='ro'?'NO_ROMANIAN_VOICE':'NO_COMPATIBLE_VOICE'});
        const native=isAndroid()&&catalog.native_playback===true;
        const initial=await request(native?'audio/narrate':'audio/synthesize',{provider:settings.provider,voice:settings.voice,text:item.text,speed:settings.speed,volume:settings.volume,...(['windows-media','espeak-ng','android-native'].includes(settings.provider)?{pitch:settings.pitch}:{}),...(isAndroid()?{speech_mode:item.voice_preview?'selected':settings.speechMode,engine_package:selected.engine_package||settings.systemEnginePackage||undefined,expected_language:language(item.language||selected.language)}:{})});jobId=initial.id;
        if(token!==epoch){await request('job/cancel',{id:jobId}).catch(()=>{});await waitJob(initial).catch(()=>{});return;}
        activeJob=jobId;state=paused?'pausedPending':'generating';renderStatus();
        const result=await waitJob(initial,{onProgress:progress=>{if(!native||token!==epoch)return;if(['playing','completed'].includes(progress.phase)&&progress.provider)producedBy=providerName(progress.provider)+(progress.voice_name?' · '+progress.voice_name:'');if(progress.phase==='recovering'){generating=true;state='recovering';}else if(paused)state='paused';else if(progress.phase==='playing'){progressBar.hidden=false;progressBar.max=Math.max(1,progress.duration_ms||1);progressBar.value=progress.position_ms||0;generating=false;state='playing';highlight(item);}else if(progress.phase==='paused')state='paused';else if(progress.phase==='preparing'||progress.phase==='synthesizing')state='generating';renderStatus();}});
        if(token!==epoch||!plan)return;
        if(native){
          if(result.narration_completed!==true)throw Object.assign(Error(),{code:'AUDIO_PLAYBACK_FAILED'});
          producedBy=providerName(result.provider)+(result.voice_name?' · '+result.voice_name:'');generating=false;preparing=false;clearHighlight();
          if(result.fallback_used)notify(t('audio.recovered',{engine:producedBy}));
          if(token===epoch&&plan)afterClip();return;
        }
        const url=result.download_url||('/api/studio/audio/file?id='+encodeURIComponent(result.artifact_id));if(!url.startsWith('/api/studio/audio/file?id='))throw Error(t('audio.failed'));
        media.src=url;media.volume=settings.volume;clipEpoch=token;generating=false;preparing=false;
        if(paused){state='paused';renderStatus();return;}
        try{await media.play();if(token===epoch){state='playing';highlight(item);}}catch{if(token===epoch){paused=true;state='ready';}}
        renderStatus();
      }catch(error){if(token===epoch){generating=false;preparing=false;paused=true;clearHighlight();issue(error);}}
      finally{if(activeJob===jobId)activeJob=null;if(token===epoch){generating=false;preparing=false;renderStatus();}}
    });
    return serial;
  }
  async function startPlan(value){stop();plan=value;paused=false;finished=false;await schedule();}
  async function play(selection=null){
    if(selection==null&&plan&&!finished){await resume();return;}
    if(selection==null&&plan&&finished){plan.unitIndex=0;plan.chapterIndex=0;if(plan.chapters.length>1)plan.units=null;paused=false;finished=false;await schedule();return;}
    const chosen=selection||getSelection();const units=selectionUnits(chosen);await startPlan({units,unitIndex:0,chapters:[],chapterIndex:0,followReader:false});
  }
  async function move(direction){
    if(!plan||preparing)return;const index=plan.unitIndex+direction;
    if(plan.units&&index>=0&&index<plan.units.length)plan.unitIndex=index;
    else if(direction>0 && plan.continuous && plan.chapterIndex===plan.chapters.length-1 && reader.getCurrent()?.next){
      const nextChapter=reader.getCurrent().next;
      plan.book=nextChapter.book;plan.chapters=[nextChapter.chapter];plan.chapterIndex=0;plan.unitIndex=0;plan.units=null;
    }
    else if(plan.chapters.length&&plan.chapterIndex+direction>=0&&plan.chapterIndex+direction<plan.chapters.length){plan.chapterIndex+=direction;plan.units=null;plan.unitIndex=direction<0?-1:0;}
    else{if(direction>0){epoch++;cancelJob();media.pause();finished=true;generating=false;paused=false;state='finished';clearHighlight();renderStatus();}return;}
    finished=false;await schedule();
  }
  let waitingForNext=false;
  function afterClip(){
    waitingForNext=true;
    clearHighlight();
    const token=epoch;
    clearTimeout(advanceTimer);
    const advance=()=>{advanceTimer=null;if(token===epoch&&plan&&!paused)move(1).catch(issue);};
    if(settings.gap)advanceTimer=setTimeout(advance,settings.gap);
    else queueMicrotask(advance);
  }
  media.addEventListener('ended',()=>{if(plan&&clipEpoch===epoch)afterClip();});
  media.addEventListener('error',()=>{if(plan&&media.getAttribute('src')){paused=true;state='error';clearHighlight();renderStatus();}});
  provider.addEventListener('change',()=>{stop();settings.provider=provider.value;if(isAndroid())settings.speechMode=provider.value==='android-native'?'android-native':provider.value==='piper'?'piper':'auto';const values=matchingVoices().filter(v=>v.provider===provider.value);
    const chosen=chooseDefaultVoice(values,sourceLanguage());settings.voice=chosen?.id??null;rememberChoice();renderSelectors();});
  voice.addEventListener('change',()=>{stop();settings.voice=voice.value;const chosen=selectedVoice();if(chosen?.engine_package)settings.systemEnginePackage=chosen.engine_package;rememberChoice();});
  function rememberChoice(){
    if(settings.voice)settings.byLanguage[language(sourceLanguage())]={provider:settings.provider,voice:settings.voice};
    save();
  }
  speechMode.input.addEventListener('change',()=>{stop();settings.speechMode=speechMode.input.value;ensureLanguageVoice();renderSelectors();renderVoices();});
  systemEngine.input.addEventListener('change',async()=>{stop();settings.systemEnginePackage=systemEngine.input.value;save();if(settings.systemEnginePackage)await request('speech/engine',{engine_package:settings.systemEnginePackage});await refreshVoices(true);});
  document.addEventListener('reader:chapter',()=>{
    if(!catalog.voices.length)return;
    const current=reader.getCurrent();
    const edition=plan?.edition??currentItem?.edition_id;
    const book=plan?.book??currentItem?.book;
    const chapter=plan?.chapters?.[plan.chapterIndex]??currentItem?.chapter;
    if(plan&&((edition&&edition!==editionId(current))||(book&&book!==current?.book)||
      (chapter!=null&&String(chapter)!==String(current?.chapter))))stop();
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
    const saved=settings.listening[editionId(reader.getCurrent())];
    resumeReading.hidden=!saved;
    if(saved)resumeReading.textContent=t('audio.resumeListening')+' · '+[saved.book,saved.chapter,saved.verse].join('.');
    pitchField.label.hidden=!['windows-media','espeak-ng','android-native'].includes(settings.provider)||(isAndroid()&&settings.provider==='espeak-ng');
    pitchValue.textContent=settings.pitch.toFixed(2)+'×';gapValue.textContent=settings.gap+' ms';
    selectionSnapshot=getSelection();fillPlayback();playback.open();}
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
  async function manageInstall(voiceId){
    if(managerBusy)return;managerBusy=true;managerCancel.textContent=t('audio.pause');renderVoices();await settlePlayback();managerAbort=new AbortController();managerProgress.hidden=false;managerCancel.hidden=false;
    try{const initial=await request('voice/install',{voice:voiceId});managerJob=initial.id;await waitJob(initial,{signal:managerAbort.signal,onProgress:p=>{managerStatus.textContent=t('audio.downloading',{percent:p.total_bytes?Math.round(100*(p.downloaded_bytes||0)/p.total_bytes):0});if(p.total_bytes){managerProgress.max=p.total_bytes;managerProgress.value=p.downloaded_bytes||0;}}});managerStatus.textContent=t('audio.installed');await refreshVoices(true);}
    catch(error){managerStatus.textContent=explain(error);if(error.name!=='AbortError')notify(explain(error),true);}
    finally{
      if(managerAbort?.signal.aborted&&managerJob){
        // Wait for the worker to flush its partial file and release the model lock.
        await waitJob(await request('job?id='+encodeURIComponent(managerJob))).catch(()=>{});
      }
      managerJob=null;managerAbort=null;managerBusy=false;managerProgress.hidden=true;managerCancel.hidden=true;await refreshVoices();
    }
  }
  async function manageRemove(item){
    if(managerBusy)return;
    if(!window.confirm(t('audio.confirmRemove',{voice:item.name})))return;
    managerBusy=true;renderVoices();try{await settlePlayback();await request('voice/remove',{voice:item.id,confirmed:true});managerStatus.textContent=t('audio.removed');await refreshVoices(true);}finally{managerBusy=false;renderVoices();}
  }
  async function preview(item){
    if(managerBusy)return;
    if(refreshPromise)await refreshPromise;
    await settlePlayback();settings.provider=item.provider;settings.voice=item.id;
    settings.byLanguage[language(item.language)]={provider:item.provider,voice:item.id};
    save();renderSelectors();const code=language(item.language);if(!previewField.input.dataset.edited)previewField.input.value=t('audio.sample'+(code==='ro'?'Ro':code==='de'?'De':'En'));
    await play({blocks:[{text:previewField.input.value,reference:t('audio.preview'),language:item.language,voice_preview:true}],text:previewField.input.value});
  }
  previewField.input.addEventListener('input',()=>previewField.input.dataset.edited='true');
  function renderVoices(){
    const filter=voiceFilter.input.value.trim().toLocaleLowerCase(common.language());voiceList.replaceChildren();
    const list=catalog.voices.filter(v=>!filter||`${v.name} ${v.language} ${providerName(v.provider)}`.toLocaleLowerCase(common.language()).includes(filter));
    for(const item of list){const card=node('article',null,'studio-voice-card');card.dataset.provider=item.provider;card.dataset.voice=item.id;card.append(node('h3',item.name),node('p',`${providerName(item.provider)} · ${item.language}`),text('p',item.installed?(item.network_required===true?'audio.networkVoice':item.runtime_available===false?'audio.runtimeMissing':isAndroid()&&item.network_required===undefined&&!item.bundled?'audio.voiceAvailabilityUnknown':'audio.available'):item.partial_bytes?'audio.pausedDownload':'audio.notInstalled','meta'));const actions=node('div',null,'studio-actions');
      if(item.managed&&!item.installed){const install=button(item.partial_bytes?'audio.resume':'audio.install',()=>manageInstall(item.id));install.dataset.voiceInstall=item.id;actions.append(install);}
      if(isAndroid()&&item.managed&&!item.installed){const pack=button('audio.importPack',async()=>{await request('voice/import',{voice:item.id});await refreshVoices(true);});actions.append(pack);}
      const bytes=item.download_bytes||item.bytes;
      if(bytes)card.append(node('p',new Intl.NumberFormat(common.language(),{maximumFractionDigits:1}).format(bytes/(1024*1024))+' MiB','meta'));
      if(item.managed&&item.installed)actions.append(button('audio.verify',async()=>{
        managerBusy=true;renderVoices();try{await waitJob(await request('voice/verify',{voice:item.id}));managerStatus.textContent=t('audio.installed');}
        catch(error){managerStatus.textContent=explain(error);}
        finally{managerBusy=false;await refreshVoices();}
      }));
      if(item.managed&&item.removable){const remove=button('audio.remove',()=>manageRemove(item));remove.dataset.voiceRemove=item.id;actions.append(remove);}
      if(item.installed&&item.runtime_available!==false){
        if(!isAndroid()||language(item.language)===language(sourceLanguage()))actions.append(button('audio.useVoice',()=>{
          stop();settings.provider=item.provider;settings.voice=item.id;
          if(isAndroid()){settings.speechMode=item.provider==='piper'?'piper':item.provider==='android-native'?'android-native':'auto';settings.systemEnginePackage=item.engine_package||'';}
          settings.byLanguage[language(sourceLanguage())]={provider:item.provider,voice:item.id};
          save();renderSelectors();managerStatus.textContent=t('audio.voice')+' · '+item.name;
        }));
        const previewButton=button('audio.preview',()=>preview(item));previewButton.dataset.voicePreview=item.id;actions.append(previewButton);}
      for(const control of actions.querySelectorAll('button'))control.disabled=managerBusy||refreshingVoices;
      if(isAndroid()){card.append(text('p',item.network_required===true?'audio.networkVoice':item.bundled?'audio.bundledVoice':item.network_required===false?'audio.offlineVoice':'audio.voiceAvailabilityUnknown','meta'));if(item.engine_name)card.append(node('p',item.engine_name,'meta'));if(item.bundled&&!item.runtime_tested)card.append(text('p','audio.runtimeNotTested','meta'));}
      if(item.license)card.append(node('p',item.license,'meta'));card.append(actions);voiceList.append(card);
    }
    if(!list.length)voiceList.append(text('p','audio.noVoices'));
  }
  voiceFilter.input.addEventListener('input',renderVoices);
  async function openVoices(){voicesDialog.open();managerStatus.textContent=t('common.loading');try{await refreshVoices(true);managerStatus.textContent='';}catch(error){managerStatus.textContent=explain(error);}}
  common.subscribe(()=>{for(const element of player.querySelectorAll('[data-audio-label]')){element.title=t(element.dataset.audioLabel);element.setAttribute('aria-label',t(element.dataset.audioLabel));}player.setAttribute('aria-label',t('audio.player'));managerProgress.setAttribute('aria-label',t('audio.downloadProgress'));renderSelectors();renderVoices();renderStatus();const old=scopeField.input.value;renderScopes();scopeField.input.value=old;});
  window.addEventListener('pagehide',stop);
  renderScopes();renderStatus();await refreshVoices();
  return{openVoices,openPlayback,play,pause,stop,refreshVoices,next:()=>move(1),previous:()=>move(-1),getState:()=>({state,provider:settings.provider,voice:settings.voice,speechMode:settings.speechMode,systemEnginePackage:settings.systemEnginePackage,producedBy,speed:settings.speed,volume:settings.volume,paused,generating,activeJob,reference:currentItem?.reference||null,scope:settings.scope}),destroy(){stop();player.remove();voicesDialog.element.remove();playback.element.remove();}};
}
export default createAudioStudio;
