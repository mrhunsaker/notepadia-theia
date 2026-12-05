const fs = require('fs');
const path = require('path');
const { assert, finish, sleep, launchPage, goto, openFile, clickEditorLine, modelText, WS } = require('./lib.js');

(async () => {
    const fixture = path.join(WS, 'unicode-overtype.txt');
    fs.writeFileSync(fixture, 'A😀BC\\n', 'utf8');
    const { browser, page, errors } = await launchPage({ viewport: { width: 1440, height: 1000 } });
    try {
        await goto(page);
        await openFile(page, 'unicode-overtype.txt');
        await clickEditorLine(page, 0);
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Insert');
        await sleep(300);
        await page.keyboard.type('Z');
        await sleep(500);
        const text = await modelText(page);
        assert('overtype replaces the complete emoji instead of leaving a surrogate half',
            text === 'AZBC\\n', JSON.stringify(text));
        assert('no page errors during Unicode overtype', errors.length === 0, JSON.stringify(errors));
    } finally {
        fs.rmSync(fixture, { force: true });
        await finish(browser, page);
    }
})().catch(error => { console.error('SCRIPT FAILED:', error.message); process.exit(1); });
