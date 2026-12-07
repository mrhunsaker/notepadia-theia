'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const childProcess = require('node:child_process');
const { NotepadiaRunServer } = require('../lib/electron-main/notepadia-run-server.js');
const allowAll = { authorize: async () => true, clearApprovals: async () => undefined };
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

class FakeChild extends EventEmitter {
    constructor() {
        super();
        this.stdout = new PassThrough();
        this.stderr = new PassThrough();
    }
}

describe('NotepadiaRunServer', () => {
    it('launches through the main-process spawn boundary and returns output and exit code', async t => {
        const child = new FakeChild();
        let received;
        t.mock.method(childProcess, 'spawn', (command, options) => {
            received = { command, options };
            return child;
        });

        const resultPromise = new NotepadiaRunServer(allowAll).run('npm test', '/workspace');
        await nextTurn();
        child.stdout.write('standard output');
        child.stderr.write(' diagnostic');
        child.emit('close', 7);

        assert.deepEqual(await resultPromise, {
            launched: true,
            code: 7,
            message: 'standard output diagnostic'
        });
        assert.equal(received.command, 'npm test');
        assert.deepEqual(received.options, {
            shell: true,
            cwd: path.resolve('/workspace'),
            windowsHide: true
        });
    });

    it('uses the main-process working directory when no cwd is provided', async t => {
        const child = new FakeChild();
        let receivedOptions;
        t.mock.method(childProcess, 'spawn', (_command, options) => {
            receivedOptions = options;
            return child;
        });

        const resultPromise = new NotepadiaRunServer(allowAll).run('node --version');
        await nextTurn();
        child.emit('close', 0);

        assert.deepEqual(await resultPromise, { launched: true, code: 0, message: undefined });
        assert.equal(receivedOptions.cwd, process.cwd());
    });

    it('reports asynchronous process launch errors as not launched', async t => {
        const child = new FakeChild();
        t.mock.method(childProcess, 'spawn', () => child);

        const resultPromise = new NotepadiaRunServer(allowAll).run('missing-command');
        await nextTurn();
        child.emit('error', new Error('ENOENT'));

        assert.deepEqual(await resultPromise, { launched: false, message: 'ENOENT' });
    });

    it('converts synchronous spawn exceptions into a failed launch result', async t => {
        t.mock.method(childProcess, 'spawn', () => {
            throw new Error('spawn rejected');
        });

        assert.deepEqual(await new NotepadiaRunServer(allowAll).run('invalid'), {
            launched: false,
            message: 'spawn rejected'
        });
    });

    it('caps combined stdout and stderr at 64 KiB', async t => {
        const child = new FakeChild();
        t.mock.method(childProcess, 'spawn', () => child);

        const resultPromise = new NotepadiaRunServer(allowAll).run('noisy-command');
        await nextTurn();
        child.stdout.write('a'.repeat(48 * 1024));
        child.stderr.write('b'.repeat(48 * 1024));
        child.emit('close', 0);

        const result = await resultPromise;
        assert.equal(result.launched, true);
        assert.equal(result.message.length, 64 * 1024);
        assert.equal(result.message, 'a'.repeat(48 * 1024) + 'b'.repeat(16 * 1024));
    });

    it('settles only once when an error is followed by close', async t => {
        const child = new FakeChild();
        t.mock.method(childProcess, 'spawn', () => child);

        const resultPromise = new NotepadiaRunServer(allowAll).run('racing-command');
        await nextTurn();
        child.emit('error', new Error('launch failed'));
        child.emit('close', 0);

        assert.deepEqual(await resultPromise, { launched: false, message: 'launch failed' });
    });
});
