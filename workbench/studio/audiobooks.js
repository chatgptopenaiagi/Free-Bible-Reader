/** Android's persistent, verse-sourced audiobook queue. */
import {canonicalSpeechLanguage,ready} from './voice-catalog.js';

export function addAudiobooks(c, reader, selected, audio) {
  const panel=c.dialog('audio.audiobooks',{id:'audiobook-dialog',wide:true});
  const scope=c.field('audio.scope','select'), voice=c.field('audio.voice','select');
  const speed=c.field('audio.speed','number','1'), books=c.field('audio.collection','select');
  books.input.multiple=true;
  books.input.size=5;
  speed.input.min='.5';speed.input.max='2';speed.input.step='.1';
  const jobs=c.node('div');
  const status=c.node('p');status.setAttribute('role','status');
  const generate=c.button('audio.generateBook',async()=>{
    generate.disabled=true;
    try {
      const current=reader.getCurrent();
      const edition=current.edition.id;
      let passages;
      switch(scope.input.value) {
        case 'selection': {
          const grouped=new Map();
          for(const block of selected()?.blocks || []) {
            if(block.edition_id!==edition || !block.book || block.chapter==null) continue;
            const key=JSON.stringify([block.book,block.chapter]);
            if(!grouped.has(key)) grouped.set(key,{book:block.book,chapter:block.chapter,verses:[]});
            grouped.get(key).verses.push(block.verse_start);
          }
          passages=[...grouped.values()];
          if(!passages.length) passages=[{book:current.book,chapter:current.chapter,verses:[reader.getSelection()?.number??current.verses[0].number]}];
          break;
        }
        case 'chapter': passages=[{book:current.book,chapter:current.chapter}];break;
        case 'book': passages=[{book:current.book}];break;
        case 'collection': passages=[...books.input.selectedOptions].map(o=>({book:o.value}));break;
      }
      await c.request('audiobooks/create',{edition,passages,voice:voice.input.value,speed:Number(speed.input.value)});
      await refresh();
    } finally {generate.disabled=!voice.input.value;}
  });
  const updateScope=()=>{books.label.hidden=scope.input.value!=='collection';};
  scope.input.onchange=updateScope;
  async function refresh(){
    const snapshot=await c.request('audiobooks');
    const fragment=document.createDocumentFragment();
    for(const job of snapshot.jobs) {
      const row=c.node('article',null,'studio-voice-card');
      row.append(c.node('strong',`#${job.id} · ${job.voice}`),c.node('p',c.t('audio.job.'+job.state)+' · '+job.clips+' '+c.t('audio.segments')));
      if(job.error)row.append(c.node('p',job.error));
      if(job.state==='complete'){
        for(const format of ['wav','zip']) {
          const save=c.button('audio.export'+format.toUpperCase(),()=>c.request('audiobooks/export',{id:job.id,format}));
          row.append(save);
        }
      } else {
        const act=job.state==='running'?'pause':'resume';
        row.append(c.button('audio.'+act,async()=>{await c.request('audiobooks/'+act,{id:job.id});await refresh();}));
      }
      fragment.append(row);
    }
    jobs.replaceChildren(fragment);
  }
  let timer;
  async function poll(){if(!panel.element.open)return;try{await refresh();}catch(e){status.textContent=e.message;}if(panel.element.open)timer=setTimeout(poll,1600);}
  panel.onClose(()=>clearTimeout(timer));
  panel.body.append(c.text('p','audio.bookNotice','notice'),scope.label,books.label,voice.label,speed.label,generate,status,jobs);
  const open=async()=>{
    c.options(scope.input,['selection','chapter','book','collection'].map(s=>[s,c.t(s==='collection'?'audio.collection':'audio.scope.'+s)]),'chapter');
    const list=reader.getCatalog().books;
    c.options(books.input,list.map(b=>[b.id,b.name]),reader.getCurrent().book);updateScope();
    const catalog=await c.request('voices');
    const lang=canonicalSpeechLanguage(reader.getCurrent().edition.language);
    const installed=catalog.voices.filter(v=>v.provider==='piper'&&ready(v)&&canonicalSpeechLanguage(v.language)===lang&&!v.noncommercial);
    c.options(voice.input,installed.map(v=>[v.id,v.name]),installed.find(v=>v.id===audio.getState().voice)?.id??installed[0]?.id);
    const restricted=reader.getCatalog().editions.find(e=>e.id===reader.getCurrent().edition.id)?.metadata?.export_allowed===false;
    generate.disabled=restricted||!voice.input.value;status.textContent=restricted?c.t('audio.bookRestricted'):generate.disabled?c.t('audio.bookMatching'):'';
    panel.open();poll();
  };
  const nav=c.node('div',null,'reader-audio-actions');
  nav.append(c.button('audio.playback',()=>audio.openPlayback()),c.button('audio.voices',()=>audio.openVoices()),c.button('audio.audiobooks',open));
  const tools=document.querySelector('.mobile-study-tools');
  if(tools)tools.append(nav);else document.getElementById('reader-navigation').after(nav);
}
