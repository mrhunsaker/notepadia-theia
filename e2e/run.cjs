const { spawnSync } = require('child_process');
const spawn = require('cross-spawn');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = process.env.E2E_PORT || '3100';
const WS = process.env.E2E_WS || path.join(os.tmpdir(), 'notepadia-e2e-ws');
const CONFIG_DIR = process.env.E2E_CONFIG_DIR || path.join(os.tmpdir(), 'notepadia-e2e-config');
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = process.env.E2E_ARTIFACTS || path.join(ROOT, 'e2e-artifacts');

const SUITES = [
    // Screenshot regression runs first so it captures a cold profile before any
    // other suite mutates persisted preferences or layout.
    'screenshots',
    'p1-core',
    'encoding',
    'eol',
    'recent',
    'bookmarks',
    'language',
    'view-menu',
    'show-symbol',
    'folding',
    'split-sync',
    'postit-fullscreen',
    'summary',
    'theme',
    'chrome',
    'toolbar',
    'search',
    'find-dialog',
    'find-replace-files',
    'incremental-search',
    'document-list',
    'spaces-tabs',
    'status-bar',
    'menus-shortcuts',
    'session-restore',
    'column-editor',
    'unicode-editing',
    'blank-ops',
    'search-mark',
    'macros',
    'escape-search',
    'sessions',
    'character-panel',
    'print',
    'tab-bar',
    'local-files',
    'backup',
    'file-menu',
    'edit-extras',
    'run-menu',
    'a11y',
    'search-results',
    'function-list'
];

function seedWorkspace() {
    fs.rmSync(WS, { recursive: true, force: true });
    fs.mkdirSync(WS, { recursive: true });
    // Fresh config dir: user-scope preferences persist server-side for the
    // browser app, so a per-run THEIA_CONFIG_DIR keeps every suite on a cold
    // profile (A6 step 6).
    fs.rmSync(CONFIG_DIR, { recursive: true, force: true });
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const write = (name, buf) => fs.writeFileSync(path.join(WS, name), buf);
    const alpha = Buffer.from('alpha\nbeta\ngamma\n', 'utf8');
    write('sample.txt', alpha);
    write('app.js', Buffer.from('function greet(name) {\n  // a comment\n  return "hello " + name;\n}\n', 'utf8'));
    write('config.json', Buffer.from('{\n  "name": "Notepadia",\n  "version": 1,\n  "values": [true, false, null]\n}\n', 'utf8'));
    write('sketch.scad', Buffer.from('cube([1, 2, 3]);\n', 'utf8'));
    fs.mkdirSync(path.join(WS, 'sub'));
    write('sub/inside.txt', alpha);
    write('script.ps1', Buffer.from('function Get-Status {\n  # a comment\n  $items = Get-ChildItem\n  if ($items) { Write-Output "found"; } else { <# block #> }\n}\n', 'utf8'));
    write('eol-lf.txt', alpha);
    write('eol-crlf.txt', Buffer.from('alpha\r\nbeta\r\ngamma\r\n', 'utf8'));
    write('enc-utf8.txt', alpha);
    write('enc-utf8bom.txt', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), alpha]));
    write('enc-utf16le.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('alpha\nbeta\ngamma\n', 'utf16le')]));
    write('enc-utf16be.txt', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from('alpha\nbeta\ngamma\n', 'utf16le').swap16()]));
    for (const f of ['recent-a.txt', 'recent-b.txt', 'recent-c.txt']) write(f, alpha);
    write('bookmarks.txt', Buffer.from('one\ntwo\nthree\nfour\nfive\n', 'utf8'));
    write('search.txt', Buffer.from('foo one foo\ntwo foo\nfoo three\nbar baz\n', 'utf8'));
    // A match beyond the 300-char LinePreview threshold and a multiline regex
    // hit, used by the Search Results rendering checks.
    write('search-longline.txt', Buffer.from('x'.repeat(320) + ' needle tail\n', 'utf8'));
    write('search-multiline.txt', Buffer.from('first\nsecond\nthird\n', 'utf8'));
    // Dedicated fixtures for the destructive Replace All checks. One per
    // suite, because each rewrites its file on disk: a shared one would hand
    // the next suite the FOO left behind instead of the seeded text.
    write('replace-dialog.txt', Buffer.from('foo one foo\ntwo foo\nfoo three\nbar baz\n', 'utf8'));
    write('replace-menu.txt', Buffer.from('foo one foo\ntwo foo\nfoo three\nbar baz\n', 'utf8'));
    // One fixture per backreference syntax so each destructive check starts
    // from the original text even when a previous editor stayed dirty.
    write('regex-replace-dollar.txt', Buffer.from('alice@example.com\nbob@test.org\ncarol@example.net\n', 'utf8'));
    write('regex-replace-backslash.txt', Buffer.from('alice@example.com\nbob@test.org\ncarol@example.net\n', 'utf8'));
    write('regex-replace-single.txt', Buffer.from('alice@example.com\nbob@test.org\n', 'utf8'));
    write('regex-replace-named.txt', Buffer.from('alice@example.com\nbob@test.org\n', 'utf8'));
    write('regex-replace-multiline.txt', Buffer.from('first\nsecond\nthird\nfourth\n', 'utf8'));
    write('regex-selection.txt', Buffer.from('xxfooyy foo\n', 'utf8'));
    write('wholeword-selection.txt', Buffer.from('xfooy foo\n', 'utf8'));
    write('extended-replace.txt', Buffer.from('alpha beta\n', 'utf8'));
    write('all-docs-a.txt', Buffer.from('foo one\ntwo foo\n', 'utf8'));
    write('all-docs-b.txt', Buffer.from('foo three\nfour foo\n', 'utf8'));
    write('replace-selection.txt', Buffer.from('foo one foo\ntwo foo\nfoo three\n', 'utf8'));
    fs.mkdirSync(path.join(WS, 'files-replace'));
    write('files-replace/one.txt', Buffer.from('alice@example.com\nbob@test.org\n', 'utf8'));
    write('files-replace/two.txt', Buffer.from('carol@example.net\n', 'utf8'));
    // One fixture per replacement syntax so each destructive check starts from
    // the original text. The long line pushes its match past the backend's
    // 300-character LinePreview threshold.
    write('files-replace/named.txt', Buffer.from('alice@example.com\n', 'utf8'));
    write('files-replace/rust-named.txt', Buffer.from('alice@example.com\n', 'utf8'));
    write('files-replace/braces.txt', Buffer.from('alice@example.com\n', 'utf8'));
    write('files-replace/dollars.txt', Buffer.from('foo=123\n', 'utf8'));
    write('files-replace/optional.txt', Buffer.from('alice\n', 'utf8'));
    write('files-replace/literal.txt', Buffer.from('foo=123\n', 'utf8'));
    write('files-replace/ext-replace.txt', Buffer.from('alpha beta\n', 'utf8'));
    write('files-replace/longline.txt', Buffer.from('x'.repeat(320) + ' alice@example.com tail\n', 'utf8'));
    write('files-replace/dirty.txt', Buffer.from('dirty one\n', 'utf8'));
    write('escape.txt', Buffer.from('alpha\tbeta\none\ttwo\nno tab here\nback\\slash\n(paren) more\n', 'utf8'));
    write('indent.txt', alpha);

    write('blank-tab.txt', Buffer.from('\talpha\n    beta\n', 'utf8'));
    write('blank-space-tab.txt', Buffer.from('    alpha\n  beta\n', 'utf8'));
    write('blank-trim.txt', Buffer.from('  pad  \n  keep  \n', 'utf8'));
    write('blank-trim-trailing.txt', Buffer.from('  pad  \nkeep  \n', 'utf8'));
    write('blank-eol.txt', Buffer.from('one\ntwo\nthree', 'utf8'));
    write('blank-unnecessary.txt', Buffer.from('a  \n\n\n\nb\t\n', 'utf8'));
    write('dup.txt', Buffer.from('x\na\na\na\nb\nb\nc\n', 'utf8'));
    write('split.txt', Buffer.from('the quick brown fox jumps over the lazy dog while the sun sets above the river and the stars begin to appear in the dark sky\n', 'utf8'));
    // C3 fixtures. foldable.txt has three nested levels so Fold Level 1..3 and
    // Fold/Unfold All all have something to act on; long.txt is tall enough that
    // a pane can actually scroll it, which synchronised scrolling needs.
    write('foldable.txt', Buffer.from([
        'function outer() {',
        '    function middle() {',
        '        function inner() {',
        '            return 1;',
        '        }',
        '        return inner();',
        '    }',
        '    return middle();',
        '}',
        ''
    ].join('\n'), 'utf8'));
    write('long.txt', Buffer.from(
        Array.from({ length: 400 }, (_, i) => `line ${i + 1} of the long fixture`).join('\n') + '\n', 'utf8'));

    for (const f of ['col-text.txt', 'col-number.txt', 'col-zeros.txt', 'col-repeated.txt']) {
        write(f, alpha);
    }
}

function httpOk(url, needle) {
    return new Promise((resolve, reject) => {
        const req = http.get(url, res => {
            let body = '';
            res.on('data', c => { body += c; if (body.length > 200000) { req.destroy(); reject(new Error('body too large')); } });
            res.on('end', () => resolve(res.statusCode === 200 && body.includes(needle)));
        });
        req.on('error', () => resolve(false));
        setTimeout(() => { req.destroy(); resolve(false); }, 4000).unref();
    });
}

async function waitForServer(child) {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) {
            throw new Error(`server process exited early (code ${child.exitCode}); is port ${PORT} already in use?`);
        }
        if (await httpOk(URL, 'Notepadia')) return;
        await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error('server did not come up at ' + URL);
}

function startServer() {
    const theia = path.join(ROOT, 'node_modules', '.bin', 'theia');
    const child = spawn(theia,
        ['start', '--app-target=browser', '--hostname', '127.0.0.1', '--port', PORT, WS],
        { cwd: path.join(ROOT, 'applications', 'browser'), stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, THEIA_CONFIG_DIR: CONFIG_DIR } });
    child.stdout.on('data', d => process.stdout.write('[server] ' + d));
    child.stderr.on('data', d => process.stdout.write('[server] ' + d));
    child.on('exit', code => { console.log(`[server] exited (${code})`); });
    return child;
}

async function main() {
    seedWorkspace();
    if (await httpOk(URL, 'Notepadia')) {
        console.error(`FATAL ${URL} already serves a Theia instance; not testing against a stale server (E2E_PORT ${PORT} busy?)`);
        process.exit(1);
    }
    const server = startServer();
    let serverLoaded = false;
    try {
        await waitForServer(server);
        serverLoaded = true;
    } catch (e) {
        console.error('FATAL', e.message);
        if (server) server.kill('SIGTERM');
        process.exit(1);
    }

    let runFailures = 0;
    const results = [];
    // Optional slicing: E2E_SUITES is an explicit comma-separated allow-list;
    // E2E_SHARD is "n/total" for a deterministic interleaved matrix shard.
    const suiteFilter = process.env.E2E_SUITES
        ? (suite => process.env.E2E_SUITES.split(',').includes(suite))
        : (() => {
            const shard = (process.env.E2E_SHARD || '').split('/').map(Number);
            if (shard.length === 2 && shard[0] >= 1 && shard[0] <= shard[1]) {
                return (_suite, index) => (index % shard[1]) === (shard[0] - 1);
            }
            return () => true;
        })();
    for (let index = 0; index < SUITES.length; index += 1) {
        const suite = SUITES[index];
        if (!suiteFilter(suite, index)) {
            continue;
        }
        const file = path.join(__dirname, suite + '.cjs');
        if (!fs.existsSync(file)) {
            console.error(`SKIP ${suite}: not implemented`);
            continue;
        }
        console.log(`\n===== ${suite} =====`);
        const res = spawnSync(process.execPath, [file], {
            cwd: ROOT,
            env: { ...process.env, E2E_URL: URL, E2E_WS: WS },
            encoding: 'utf8',
            timeout: 240000
        });
        const output = (res.stdout || '') + (res.stderr || '');
        process.stdout.write(output);
        fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
        fs.writeFileSync(path.join(ARTIFACT_DIR, suite + '.log'), output);
        const softFail = /SUMMARY checks=[0-9]+ failures=[1-9]/.test(output) || res.status !== 0;
        if (softFail) {
            runFailures += 1;
            results.push({ suite, status: 'failed' });
            console.log(`RESULT ${suite}: FAILED`);
        } else {
            results.push({ suite, status: 'passed' });
            console.log(`RESULT ${suite}: passed`);
        }
    }
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'results.json'), JSON.stringify(results, null, 2) + '\n');
    if (server) server.kill('SIGTERM');
    try { await new Promise(r => server.on('exit', r)); } catch { }
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'status.txt'), runFailures ? 'failed\n' : 'passed\n');
    if (runFailures) {
        console.error(`\ne2e failed: ${runFailures} suite(s)`);
        process.exit(1);
    }
    console.log('\ne2e passed: all suites green');
    process.exit(0);
}

main();