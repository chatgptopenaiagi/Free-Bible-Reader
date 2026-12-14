// Body evaluated by ReaderAcceptance in the installed reader, after provisioning.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const element = id => document.getElementById(id);
async function until(test, label, timeout = 30000) {
    const deadline = Date.now() + timeout;
    do {
        const value = test();
        if (value) return value;
        await wait(100);
    } while (Date.now() < deadline);
    throw new Error('Timed out waiting for ' + label);
}
async function request(path, body) {
    const response = await fetch('/api/' + path, body && {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(path + ' ' + JSON.stringify(result));
    return result;
}
async function job(path, body) {
    let task = await request(path, body);
    while (['RUNNING','QUEUED'].includes(task.state)) {
        await wait(200);
        task = await request('studio/job?id=' + task.id);
    }
    if (task.state !== 'COMPLETE') throw new Error(path + ' ' + JSON.stringify(task.error));
    return task.result;
}
function choose(id, value) {
    const select = element(id);
    select.value = String(value);
    if (select.value !== String(value)) throw new Error('Unavailable choice ' + id + ' ' + value);
    select.dispatchEvent(new Event('change', {bubbles: true}));
}
const checks = [];
for (const [edition, language, voice, query] of [
    ['romcor','ro','ro_RO-mihai-medium','pamant'],
    ['deu1912','de','de_DE-thorsten-medium','fur']
]) {
    const library = await request('reader/catalog?edition=' + edition);
    const name = library.editions.find(row => row.id === edition)?.name;
    if (!name) throw new Error('Required edition missing: ' + edition);
    choose('reader-edition', edition);
    await until(() => element('reader-edition-label').textContent.includes(name), 'edition change');
    let spokenText;
    for (const [book, chapter, verse] of [['Gen',1,1],['Ps',23,1],['John',3,16],['Rev',22,21]]) {
        choose('reader-book', book);
        await until(() => document.querySelector('[data-reference="' + book + '.1.1"]'), book);
        if (element('reader-chapter').value !== String(chapter)) choose('reader-chapter', chapter);
        const ref = [book,chapter,verse].join('.');
        const data = await request('reader/chapter?' + new URLSearchParams({edition,book,chapter}));
        const row = data.verses.find(item => item.reference === ref);
        const paragraph = await until(() => {
            const node = document.querySelector('.scripture-verse[data-reference="' + ref + '"]');
            return node?.querySelector('button:enabled') && node;
        }, ref);
        if (!row?.text || !paragraph.textContent.includes(row.text)) throw new Error('Rendered passage differs: ' + ref);
        paragraph.querySelector('button').click();
        if (!paragraph.classList.contains('selected')) throw new Error('Verse selection failed: ' + ref);
        if (ref === 'John.3.16') spokenText = row.text;
        checks.push({edition,ref,sha256:row.text_sha256});
    }
    const hits = await job('studio/search',{edition,query,mode:'words',diacritics:'folded',limit:3});
    if (hits.total < 1 || !hits.results[0].text) throw new Error('Folded search returned no text for ' + query);
    const audio = await job('studio/audio/narrate',{
        provider:'piper',voice,expected_language:language,speech_mode:'selected',text:spokenText,speed:1.75,volume:0.6
    });
    if (!audio.nonzero_audio_samples || !audio.narration_completed || audio.voice !== voice)
        throw new Error('Offline playback failed: ' + JSON.stringify(audio));
    checks.push({edition,search:hits.total,voice,seconds:audio.duration_seconds,pcmFileSha256:audio.sha256});
}
return checks;
