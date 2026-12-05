'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { FileRunCommandApprovalStore, RunCommandAuthorizer } = require('../lib/electron-main/run-command-authorizer.js');

describe('RunCommandAuthorizer', () => {
    it('prompts once for an exact command and working directory, then remembers approval', async () => {
        const approvals = new Set();
        const store = {
            has: async key => approvals.has(key),
            add: async key => { approvals.add(key); },
            clear: async () => { approvals.clear(); }
        };
        let prompts = 0;
        const authorizer = new RunCommandAuthorizer(store, {
            confirm: async (command, cwd) => {
                prompts++;
                assert.equal(command, 'npm test');
                assert.equal(cwd, path.resolve('/workspace'));
                return true;
            }
        });

        assert.equal(await authorizer.authorize('npm test', '/workspace'), true);
        assert.equal(await authorizer.authorize('npm test', '/workspace'), true);
        assert.equal(prompts, 1);
    });

    it('does not reuse approval for a different command or working directory', async () => {
        const approvals = new Set();
        const store = {
            has: async key => approvals.has(key),
            add: async key => { approvals.add(key); },
            clear: async () => { approvals.clear(); }
        };
        let prompts = 0;
        const authorizer = new RunCommandAuthorizer(store, {
            confirm: async () => { prompts++; return true; }
        });

        await authorizer.authorize('npm test', '/workspace');
        await authorizer.authorize('npm test', '/other');
        await authorizer.authorize('npm build', '/workspace');
        assert.equal(prompts, 3);
    });

    it('denies without persisting when the user declines', async () => {
        let writes = 0;
        const authorizer = new RunCommandAuthorizer({
            has: async () => false,
            add: async () => { writes++; },
            clear: async () => { writes = 0; }
        }, { confirm: async () => false });

        assert.equal(await authorizer.authorize('dangerous-command'), false);
        assert.equal(writes, 0);
    });

    it('fails closed when approval cannot be persisted', async () => {
        const authorizer = new RunCommandAuthorizer({
            has: async () => false,
            add: async () => { throw new Error('disk unavailable'); },
            clear: async () => undefined
        }, { confirm: async () => true });

        await assert.rejects(authorizer.authorize('npm test'), /disk unavailable/);
    });

    it('clears saved approvals and invalidates a prompt that was still open', async () => {
        const approvals = new Set(['existing']);
        let resolvePrompt;
        const authorizer = new RunCommandAuthorizer({
            has: async key => approvals.has(key),
            add: async key => { approvals.add(key); },
            clear: async () => { approvals.clear(); }
        }, {
            confirm: () => new Promise(resolve => { resolvePrompt = resolve; })
        });
        const pending = authorizer.authorize('pending-command', '/workspace');
        await authorizer.clearApprovals();
        resolvePrompt(true);
        assert.equal(await pending, false);
        assert.equal(approvals.size, 0);
    });

    it('persists approvals atomically in the supplied user-data directory', async () => {
        const directory = await mkdtemp(path.join(os.tmpdir(), 'notepadia-run-'));
        try {
            const file = path.join(directory, 'approvals.json');
            const first = new FileRunCommandApprovalStore(file);
            await first.add('approval-digest');
            assert.equal(await first.has('approval-digest'), true);
            const saved = JSON.parse(await readFile(file, 'utf8'));
            assert.deepEqual(saved, ['approval-digest']);
            assert.equal(await new FileRunCommandApprovalStore(file).has('approval-digest'), true);
            await first.clear();
            assert.equal(await first.has('approval-digest'), false);
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});
