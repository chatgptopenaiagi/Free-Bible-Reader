/** Main reader entry points for editions, books, chapters and local imports. */
export function scriptureLibrary(c,reader,library,translator){
  const bar=document.getElementById('scripture-library');
  const {node,text,button,request}=c;
  const key=name=>'library.'+name;
  const title=(tag,name)=>text(tag,key(name));
  const action=(name,fn)=>button(key(name),fn);
  const current=()=>reader.getCurrent();
  const choose=async edition=>reader.open({...reader.getPosition(),edition});
  const nameOf=book=>translator.has('books.'+book.id)?translator.t('books.'+book.id):book.name;
  let shelf,books,progress=false;

  async function cornilescu(){
    if(reader.getCatalog().editions.some(e=>e.id==='romcor')){await choose('romcor');return;}
    if(progress)return;
    progress=true;
    featured.disabled=true;
    try{
      c.notify(c.t(key('fetching')));
      await c.waitJob(await request('library/cornilescu',{}));
      await reader.refresh();
      await choose('romcor');
    }finally{progress=false;featured.disabled=false;sync();}
  }
  const featured=action('installCorn',cornilescu);
  featured.id='cornilescu-action';
  function sync(){
    const installed=reader.getCatalog()?.editions.some(e=>e.id==='romcor');
    featured.dataset.studioKey=key(installed?'readCorn':'installCorn');
    featured.textContent=c.t(featured.dataset.studioKey);
  }

  async function openShelf(){
    shelf??=c.dialog(key('shelf'),{id:'scripture-shelf',wide:true});
    shelf.body.replaceChildren();
    const cat=reader.getCatalog();
    const grid=node('div',null,'edition-cards');
    shelf.body.append(grid);
    const collator=new Intl.Collator(c.language());
    const rank=e=>e.id==='romcor'?0:e.language==='ro'?1:e.language===c.language()?2:3;
    const editions=[...cat.editions].sort((a,b)=>rank(a)-rank(b)||collator.compare(a.name,b.name));
    const langNames=new Intl.DisplayNames([c.language()],{type:'language'});
    if(!editions.some(e=>e.id==='romcor')){
      const card=node('article',null,'edition-card featured-edition');
      card.append(node('h3','Dumitru Cornilescu 1924'),node('p','Română · Latn · SBIR 2014 · CrossWire'),action('installCorn',async()=>{await cornilescu();shelf.close();}));grid.append(card);
    }
    for(const e of editions){
      const card=node('article',null,'edition-card'),m=e.metadata;
      let language=e.language;try{language=langNames.of(language);}catch{}
      card.dataset.edition=e.id;
      const status=['complete','partial'].includes(m.completeness)?m.completeness:'unverified';
      card.append(node('h3',e.name),node('p',[language,m.script,m.year].filter(Boolean).join(' · ')),
        text('p',key('counts'),'',{books:m.book_count,chapters:m.chapter_count,verses:m.verse_count}),
        node('p',c.t(key(status))+' · '+c.t(key('offline'))),
        action('read',async()=>{await choose(e.id);shelf.close();}));
      grid.append(card);
    }
    if(['standard','complete'].includes(globalThis.FBRPlatform?.variant)){
      const listed=new Set(editions.map(e=>e.id));
      for(const pack of await request('reader/packs')){
        if(listed.has(pack.id))continue;
        const card=node('article',null,'edition-card');
        const install=button('audio.install',async()=>{install.disabled=true;try{await c.waitJob(await request('reader/pack',{edition:pack.id}));await reader.refresh();await openShelf();}finally{install.disabled=false;}});
        card.append(node('h3',pack.name),node('p',(pack.bytes/1048576).toFixed(1)+' MiB'),install);grid.append(card);
      }
    }
    const docs=await request('library/pdfs');
    if(docs.length){shelf.body.append(title('h3','pdfShelf'));for(const doc of docs){
      const link=node('a',doc.name);link.href='/api/studio/library/pdf?id='+doc.id;link.target='_blank';link.rel='noopener';shelf.body.append(link);
    }}
    shelf.body.append(title('h3','localEditions'));
    const local=node('div',null,'book-buttons');
    for(const name of ['Dumitru Cornilescu 1921','Dumitru Cornilescu 1931','Biblia Ortodoxă','Biblia de la București 1688','Biblia Bartolomeu Anania']){
      const b=node('button',name);b.type='button';b.onclick=()=>{shelf.close();library.openImport({selectedEdition:{name,language:'ro'}});};local.append(b);
    }
    shelf.body.append(local);if(!shelf.element.open)shelf.open();
  }

  function openBooks(){
    books??=c.dialog(key('chooseBook'),{id:'scripture-books',wide:true});
    books.body.replaceChildren();
    const cat=reader.getCatalog(),groups=node('div',null,'testament-tabs'),grid=node('div',null,'book-buttons');
    function show(group){
      for(const b of groups.children)b.setAttribute('aria-pressed',String(b.dataset.group===group));
      grid.replaceChildren();
      for(const book of cat.books.filter(b=>group==='all'||b.testament===group)){
        const b=node('button',nameOf(book));b.dataset.book=book.id;
        b.setAttribute('aria-current',String(book.id===current()?.book));
        b.onclick=async()=>{await reader.open({edition:cat.selected_edition,book:book.id,chapter:book.chapter_labels[0]});books.close();};
        grid.append(b);
      }
    }
    for(const g of ['all','OT','NT','DC','other']){
      if(g!=='all'&&!cat.books.some(b=>b.testament===g))continue;
      const b=action('group'+g,()=>show(g));b.dataset.group=g;groups.append(b);
    }
    books.body.append(node('p',current()?.edition.name),groups,grid);show('all');books.open();
  }
  const menu=node('div',null,'library-launch');
  const shelfButton=action('shelf',openShelf);shelfButton.id='open-scripture-shelf';
  const importButton=action('importMain',()=>library.openImport());importButton.id='import-scripture';
  menu.append(shelfButton,importButton,featured);
  bar.append(menu);
  const nav=document.getElementById('scripture-navigation');
  const pick=action('chooseBook',openBooks);pick.id='open-scripture-books';
  const jump=c.field(key('passage'));jump.input.placeholder='Ioan 3:16';jump.input.autocomplete='off';
  const jumpForm=node('form',null,'passage-jump');
  const go=title('button','go');go.type='submit';jumpForm.append(jump.label,go);
  jumpForm.onsubmit=async event=>{
    event.preventDefault();const match=/^(.+?)\s+(\d+)(?:[:.](\d+(?:-\d+)?))?$/.exec(jump.input.value.trim());
    const fold=s=>s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
    const cat=reader.getCatalog(),book=match&&cat.books.find(b=>[b.name,b.id,nameOf(b)].some(s=>fold(s)===fold(match[1])));
    if(!book||!book.chapter_labels.some(v=>String(v)===match[2]))return c.notify(c.t(key('passageError')),true);
    await reader.open({edition:cat.selected_edition,book:book.id,chapter:match[2],verse:match[3],selectedVerse:match[3]});
  };
  nav.append(pick,action('chapterCompare',()=>document.dispatchEvent(new Event('compare-chapter'))),action('fullscreen',async()=>{
    if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();
  }),jumpForm);
  document.addEventListener('reader:chapter',sync);c.subscribe(sync);sync();
}
