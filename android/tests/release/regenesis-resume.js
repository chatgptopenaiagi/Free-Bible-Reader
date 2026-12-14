// Execute in a newly launched reader after regenesis-listening.js.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const element = id => document.getElementById(id);
async function until(test, label) {
    const deadline = Date.now() + 45000;
    do { if (test()) return; await wait(100); } while (Date.now() < deadline);
    throw new Error('Timed out waiting for ' + label);
}
const edition = element('reader-edition').value;
const audio = JSON.parse(localStorage.getItem('free-bible-reader.audio.v1'));
const expected = audio.listening[edition];
const voice = 'de_DE-thorsten-medium';
if (edition !== 'deu1912' || audio.voice !== voice || expected.book !== 'Ps' ||
    String(expected.chapter) !== '118' || String(expected.verse) !== '1') throw new Error('Reader did not restore its last listening position');
element('studio-audio-settings').click();
await until(() => element('studio-playback-dialog').open && !element('studio-resume-listening').hidden,'resume control');
element('studio-resume-listening').click();
const ref = '[data-reference="Ps.118.1"]';
await until(() => document.querySelector('.scripture-verse.narrating' + ref),'resumed verse highlight');
element('studio-audio-stop').click();
const target = document.querySelector('.scripture-verse' + ref);
for (const action of ['bookmark','highlight']) {
    target.querySelector('[data-source-data]').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true}));
    await until(() => document.querySelector('#studio-context-menu [data-context-action=' + action + ']'),action);
    document.querySelector('#studio-context-menu [data-context-action=' + action + ']').click();
    if (action === 'highlight') {
        await until(() => element('workspace-item-save'),'highlight color');
        element('workspace-item-save').click();
    }
    await until(() => target.querySelectorAll('.studio-annotation-badge').length >= (action === 'highlight' ? 2 : 1), action + ' annotation');
}
await wait(400);
return {edition,voice,resumed:'Ps.118.1',marks:target.querySelectorAll('.studio-annotation-badge').length};
