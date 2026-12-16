// Installed WebView test. Run with both verified models and both texts offline.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const element = id => document.getElementById(id);
async function until(test, label) {
    const deadline = Date.now() + 60000;
    do { if (test()) return; await wait(100); } while (Date.now() < deadline);
    throw new Error('Timed out waiting for ' + label + ': ' + element('studio-audio-status')?.textContent);
}
function choose(id, value, event = 'change') {
    const input = element(id);
    input.value = String(value);
    if (input.value !== String(value)) throw new Error('Missing ' + id + ' ' + value);
    input.dispatchEvent(new Event(event, {bubbles:true}));
}
const active = ref => document.querySelector('.scripture-verse.narrating[data-reference="' + ref + '"]');
const verse = ref => document.querySelector('.scripture-verse[data-reference="' + ref + '"] button:enabled');
const evidence = [];
for (const [edition, name, voice] of [
    ['romcor','Cornilescu','ro_RO-mihai-medium'],
    ['deu1912','Luther','de_DE-thorsten-medium']
]) {
    choose('reader-edition',edition);
    await until(() => element('reader-edition-label').textContent.includes(name), edition);
    choose('reader-book','Ps');
    await until(() => verse('Ps.1.1'), 'Psalm 1');
    choose('reader-chapter',117);
    await until(() => verse('Ps.117.2'), 'Psalm 117');
    verse('Ps.117.2').click();
    // Scripture navigation is available before Android finishes enumerating voices.
    await until(() => document.querySelector('#studio-audio-provider:enabled option[value="piper"]'), 'Piper provider');
    choose('studio-audio-provider','piper');
    choose('studio-audio-voice',voice);
    element('studio-audio-settings').click();
    await until(() => element('studio-playback-dialog').open, 'playback settings');
    choose('studio-playback-scope','continuous');
    choose('studio-playback-speed',2,'input');
    element('studio-playback-begin').click();
    await until(() => active('Ps.117.2'), edition + ' first speaking verse');
    await until(() => active('Ps.118.1'), edition + ' following chapter');
    element('studio-audio-stop').click();
    const state = JSON.parse(localStorage.getItem('free-bible-reader.audio.v1'));
    const point = state.listening[edition];
    if (state.voice !== voice || point.book !== 'Ps' || String(point.chapter) !== '118' || String(point.verse) !== '1')
        throw new Error('Wrong saved listening position: ' + JSON.stringify({voice:state.voice,point}));
    evidence.push({edition,voice,first:'Ps.117.2',next:'Ps.118.1',point});
    await wait(500);
}
return evidence;
