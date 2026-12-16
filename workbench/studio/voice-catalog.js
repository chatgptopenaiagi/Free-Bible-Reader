/** The same offline catalogue drives voice discovery and playback on both hosts. */
const aliases = {ron:'ro',rum:'ro',deu:'de',ger:'de',eng:'en',fra:'fr',fre:'fr',
  ita:'it',spa:'es',ces:'cs',cze:'cs',rus:'ru',ukr:'uk',lat:'la',heb:'he',ell:'el'};
export function canonicalSpeechLanguage(locale) {
  const code=String(locale||'').trim().toLowerCase().split(/[-_]/)[0];
  return aliases[code] || code;
}
export function ready(v) {
  return v.installed && v.runtime_available!==false && !(v.managed && v.runtime_tested===false);
}
export function chooseDefaultVoice(voices,sourceLanguage,stored=null) {
  const language=canonicalSpeechLanguage(sourceLanguage);
  const matches=voices.filter(v=>ready(v) && canonicalSpeechLanguage(v.language)===language);
  const saved=matches.find(v=>v.provider===stored?.provider && v.id===stored?.voice);
  const from=provider=>matches.filter(v=>v.provider===provider);
  const windows=provider=>from(provider).find(v=>v.name.toLowerCase().includes('david')) || from(provider)[0];
  return saved || from('piper')[0] || from('android-native').find(v=>v.network_required===false)
    || windows('windows-sapi') || windows('windows-media')
    || from('espeak-ng').find(v=>v.id===(language==='en'?'en-us':language))
    || from('espeak-ng')[0] || null;
}
export const voiceKey=v=>v.provider+'|'+v.id;
export function foldLabel(value,ignoreMarks=true) {
  let s=String(value??'').normalize('NFC').toLowerCase().replace(/ß/g,'ss');
  if(ignoreMarks)s=s.normalize('NFKD').replace(/\p{M}/gu,'');
  return s.replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
}

const display=new Map();
export function localName(code,type,ui) {
  if(!code)return '';
  const key=[code,type,ui].join(':');
  if(!display.has(key)) {
    try {display.set(key,new Intl.DisplayNames([ui],{type,fallback:'none'}).of(code)||code);}
    catch {display.set(key,code);}
  }
  return display.get(key);
}
const romanian=['România','Romania','Romanian','română','românesc','romana','Rumänien','Rumänisch'];
const regions={RO:['România','Romania','Rumänien'],DE:['Germany','Germania','Deutschland'],
  AT:['Austria','Österreich','Oesterreich'],GB:['Great Britain','United Kingdom','UK','Regatul Unit','Marea Britanie'],
  US:['United States','USA','Statele Unite','Vereinigte Staaten']};
const qualityNames={low:'scăzută niedrig',medium:'medie mittel mittlere',high:'înaltă hoch hohe'};
const status={
  installed:['installed','instalat','instalată','instalate','installiert'],
  download:['downloadable','download','available','disponibilă','disponibile','descărcare','herunterladen','verfügbar'],
  favorite:['favorite','favourite','favorită','favorit','Favoriten'],
  female:['female','feminin','feminină','weiblich'],male:['male','masculin','masculină','männlich'],
  offline:['offline','local'],network:['network','online','internet','rețea','Netzwerk']
};

export function describeVoice(v,ui='en',settings={}) {
  const key=voiceKey(v);
  const parts=String(v.language||'').replace(/_/g,'-').split('-');
  const code=canonicalSpeechLanguage(parts[0]);
  // Only an explicit region subtag conveys a country. Never maximize a locale.
  let region='';
  try {region=new Intl.Locale(parts.join('-')).region||'';} catch {}
  const languageName=localName(code,'language',ui),country=localName(region,'region',ui);
  const nativeName=localName(code,'language',code);
  const gender=({female:'female',male:'male','--/f':'female','--/m':'male'})[String(v.gender||'').toLowerCase()]||'';
  const installed=!!ready(v);
  const downloadable=!!(v.managed && !installed && v.runtime_available!==false && !v.bundled);
  const offline=v.network_required===false || ['windows-sapi','windows-media','espeak-ng','piper'].includes(v.provider);
  const favorite=!!settings.favorites?.includes(key);
  const languages=[...new Set([ui,'en','ro','de'])];
  const labels=[v.id,v.name,v.speaker,v.language,v.quality,qualityNames[v.quality],v.accent,v.provider,v.engine_name,v.engine_package,
    v.voice_name,v.architecture,v.repository?.split('/').at(-2),v.license,code,nativeName,region,
    ...languages.flatMap(lang=>[localName(code,'language',lang),localName(region,'region',lang)]),
    ...regions[region]||[],...code==='ro'?romanian.slice(2,6):[],...code==='de'?['Deutsch','German','germană']:[],
    ...installed?status.installed:[],...downloadable?status.download:[],
    ...status[gender]||[],...offline?status.offline:v.network_required?status.network:[]];
  return {...v,key,code,region,country,nativeName,languageName,gender,installed,downloadable,offline,
    favorite,lastUsed:settings.used?.[key]||0,labels:labels.filter(Boolean).join(' ')};
}

function includes(v,term,haystack,ignoreMarks) {
  const label=s=>foldLabel(s,ignoreMarks);
  for(const [key,active] of Object.entries({male:v.gender==='male',female:v.gender==='female',
    installed:v.installed,download:v.downloadable,favorite:v.favorite,offline:v.offline,network:v.network_required===true})){
    if(status[key].some(s=>label(s)===term))return active;
  }
  if(/^[a-z]{2}$/.test(term))
    return v.code===term || v.region.toLowerCase()===term || (term==='uk'&&v.region==='GB')
      || [v.name,v.speaker].some(name=>name&&label(name).startsWith(term));
  if(['austria','österreich','osterreich','oesterreich'].includes(term))return v.region==='AT';
  if(['romania','românia','rumänien','rumanien'].includes(term))return v.region==='RO';
  return haystack.includes(term);
}

// Android reports numeric Voice.getQuality() scores. Piper reports named
// tiers. Keep the original value as the filter key and collate labels as text.
export function voiceChoices(voices,key,label,ui='en') {
  const choices=new Map();
  for(const v of voices)if(v[key]!=null && v[key]!==''){
    const id=String(v[key]);
    if(!choices.has(id))choices.set(id,String(label(v)??id));
  }
  const collator=new Intl.Collator(ui,{numeric:true,sensitivity:'base'});
  return [...choices].sort((a,b)=>collator.compare(a[1],b[1]));
}

export function filterVoices(voices,filters={},ui='en') {
  const {tab='all',country,language,engine,quality,gender,offline,installed,favorite,
    ignoreMarks=true,sort='installed',query=''}=filters;
  const terms=foldLabel(query,ignoreMarks).split(' ').filter(Boolean);
  const locale=/^([a-z]{2,3})(?:[-_]|\s+)([a-z]{2}|\d{3})$/i.exec(query.trim());
  const id=terms.join(' ');
  const result=voices.filter(v=>{
    if((tab==='installed'||installed) && !v.installed || tab==='download' && !v.downloadable ||
        (tab==='favorite'||favorite) && !v.favorite || tab==='ro' && v.code!=='ro' ||
        tab==='storage' && !(v.managed && (v.installed||v.removable||v.partial_bytes)))return false;
    if(country && v.region!==country || language && v.code!==language || engine && v.provider!==engine ||
        quality && String(v.quality)!==quality || gender && v.gender!==gender || offline && !v.offline)return false;
    if(locale)return v.code===canonicalSpeechLanguage(locale[1]) && v.region===locale[2].toUpperCase();
    if(!terms.length)return true;
    // Keep engine IDs with internal short labels (e.g. ro-ro-x-vfv-local) searchable.
    if(terms.length>1&&foldLabel(v.id,ignoreMarks).includes(id))return true;
    const haystack=foldLabel(v.labels+(v.favorite?' '+status.favorite.join(' '):''),ignoreMarks);
    return terms.every(term=>includes(v,term,haystack,ignoreMarks));
  });
  const collator=new Intl.Collator(ui,{sensitivity:'base',numeric:true});
  const compare=(a,b)=>collator.compare(a||'',b||'');
  const priority=v=>({high:3,medium:2,low:1})[v.quality]||Number(v.quality)||0;
  const sorts={
    name:(a,b)=>compare(a.name,b.name),reverse:(a,b)=>compare(b.name,a.name),
    country:(a,b)=>compare(a.country||'\uffff',b.country||'\uffff'),
    language:(a,b)=>compare(a.languageName,b.languageName),provider:(a,b)=>compare(a.provider,b.provider),
    quality:(a,b)=>priority(b)-priority(a),
    size:(a,b)=>(a.download_bytes||Infinity)-(b.download_bytes||Infinity),
    installed:(a,b)=>Number(b.installed)-Number(a.installed),
    favorite:(a,b)=>Number(b.favorite)-Number(a.favorite),
    recent:(a,b)=>b.lastUsed-a.lastUsed
  };
  return result.sort((a,b)=>(sorts[sort]||sorts.name)(a,b)||sorts.name(a,b)||compare(a.id,b.id));
}

export function previewText(code,ui) {
  return ({
    ro:'La început Dumnezeu a făcut cerurile și pământul.',
    en:'In the beginning was the Word.',de:'Am Anfang war das Wort.',
    es:'En el principio era el Verbo.',fr:'Au commencement était la Parole.',
    it:'Nel principio era la Parola.',cs:'Na počátku bylo Slovo.',uk:'На початку було Слово.',
    ru:'В начале было Слово.',la:'In principio erat Verbum.',grc:'Ἐν ἀρχῇ ἦν ὁ λόγος.',
    el:'Στην αρχή ήταν ο Λόγος.',he:'בְּרֵאשִׁית בָּרָא אֱלֹהִים',ar:'فِي الْبَدْءِ كَانَ الْكَلِمَةُ'
  })[code] || localName(code,'language',code) || ui;
}
