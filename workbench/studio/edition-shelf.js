/** Render installed editions together with verified, individually installable packs. */
export function createEditionShelf(c, reader, shelf, choose) {
  const {node, text, field, button, request, waitJob, t} = c;
  const key = name => 'library.' + name;
  const actions = new Map();
  const filter = field(key('filterEditions'), 'search');
  const grid = node('div', null, 'edition-cards');
  const noMatches = text('p', key('noEditions'));
  const fold = value => String(value).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const size = bytes => new Intl.NumberFormat(c.language(), {maximumFractionDigits: 1}).format(bytes / 1048576) + ' MiB';
  let entries = [];
  let revision = 0;

  function applyFilter() {
    const query = fold(filter.input.value.trim());
    let visible = 0;
    for (const card of grid.children) {
      card.hidden = !card.dataset.search.includes(query);
      if (!card.hidden) visible++;
    }
    noMatches.hidden = visible > 0;
  }
  filter.input.addEventListener('input', applyFilter);

  async function install(id) {
    if (actions.has(id)) return;
    const task = {job: null};
    actions.set(id, task);
    draw();
    try {
      task.job = await request('reader/pack', {edition: id});
      draw();
      await waitJob(task.job, {onProgress(report) {
        const progress = [...grid.children].find(card => card.dataset.edition === id)?.querySelector('progress');
        const bytes = report.downloaded_bytes ?? report.bytes ?? report.downloaded;
        if (progress && Number.isFinite(bytes)) progress.value = bytes;
      }});
      await reader.refresh();
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    } finally {
      actions.delete(id);
      await refresh();
    }
  }

  function draw() {
    const names = new Intl.DisplayNames([c.language()], {type: 'language'});
    grid.replaceChildren();
    for (const {edition, pack} of entries) {
      const rec = edition || pack;
      const meta = edition?.metadata || {};
      let language = rec.language;
      try { language = names.of(language); } catch {}
      const card = node('article', null, 'edition-card');
      card.dataset.edition = rec.id;
      const title = node('h3', rec.name);
      const bytes = meta.storage_bytes ?? pack?.bytes;
      const details = [language, meta.script, meta.year ?? pack?.year, bytes ? (meta.shared_storage ? t(key('sharedSize'), {size:size(bytes)}) : size(bytes)) : ''].filter(Boolean);
      card.append(title, node('p', details.join(' · ')));
      const license = rec.license || pack?.license;
      if (license) card.append(node('p', license, 'meta'));
      if (edition) {
        const coverage = ['complete','partial'].includes(meta.completeness) ? meta.completeness : 'unverified';
        card.append(text('p', key('counts'), '', {books: meta.book_count, chapters: meta.chapter_count, verses: meta.verse_count}),
          text('p', key(coverage), 'meta'));
      }
      const installed = !!edition && (!pack || pack.status === 'installed');
      const status = installed ? 'offline' : pack?.status === 'available' && !pack.downloadable ? 'missingBundled' : pack?.status === 'partial' ? 'pausedPack' : pack?.status === 'invalid' ? 'invalidPack' : 'availablePack';
      card.append(text('p', key(status)));
      const controls = node('div', null, 'studio-actions');
      if (installed) controls.append(button(key('read'), async () => {await choose(rec.id); shelf.close();}));
      const active = actions.get(rec.id);
      if (active) {
        const progress = node('progress');
        progress.max = pack.bytes;
        progress.setAttribute('aria-label', rec.name);
        const pause = button(key('pausePack'), async () => {
          pause.disabled = true;
          try { await request('job/cancel', {id: active.job.id}); } catch (error) {pause.disabled = false; throw error;}
        });
        pause.disabled = !active.job;
        controls.append(progress, pause);
      } else if (pack) {
        if (pack.downloadable && !installed && pack.status !== 'invalid') controls.append(button(key(pack.status === 'partial' ? 'resumePack' : 'installPack'), () => install(rec.id)));
        if (installed) controls.append(button(key('verifyPack'), async () => {
          await request('reader/pack/verify', {edition: rec.id});
          c.notify(t(key('verifiedPack'), {name: rec.name}));
        }));
        if (pack.removable) controls.append(button(key('removePack'), async () => {
          if (!window.confirm(t(key('confirmRemovePack'), {name: rec.name}))) return;
          const current = reader.getCurrent()?.edition.id === rec.id;
          await request('reader/pack/remove', {edition: rec.id, confirmed: true});
          await reader.refresh(current ? 'web' : null);
          await refresh();
        }));
      }
      card.append(controls);
      card.dataset.search = fold([rec.id, rec.name, rec.language, ...details, license, t(key(status))].join(' '));
      grid.append(card);
    }
    applyFilter();
  }

  async function refresh() {
    const token = ++revision;
    const editions = reader.getCatalog().editions;
    let packs = [];
    if (!globalThis.FBRPlatform || ['standard','complete'].includes(globalThis.FBRPlatform.variant)) {
      packs = await request('reader/packs');
    }
    if (token !== revision) return;
    const byId = new Map(editions.map(edition => [edition.id, {edition}]));
    for (const pack of packs) byId.set(pack.id, {...byId.get(pack.id), pack});
    const rank = entry => {
      const item = entry.edition || entry.pack;
      return item.id === 'romcor' ? 0 : item.language === c.language() ? 1 : entry.edition ? 2 : 3;
    };
    const collator = new Intl.Collator(c.language());
    entries = [...byId.values()].sort((a,b) => rank(a)-rank(b) || collator.compare((a.edition||a.pack).name, (b.edition||b.pack).name));
    draw();
  }
  return {mount() {shelf.body.append(filter.label, grid, noMatches); return refresh();}};
}
