'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
    RpcConnectionHandler,
    RpcProxyFactory
} = require('@theia/core/lib/common/messaging/proxy-factory');
const {
    ForwardingChannel
} = require('@theia/core/lib/common/message-rpc/channel');
const {
    Uint8ArrayReadBuffer,
    Uint8ArrayWriteBuffer
} = require('@theia/core/lib/common/message-rpc/uint8-array-message-buffer');
const { NotepadiaRunPath } = require('../lib/common/notepadia-run-protocol.js');
const { NotepadiaRunServer } = require('../lib/electron-main/notepadia-run-server.js');

/**
 * A pair of in-memory Theia channels. The test deliberately uses Theia's
 * RpcConnectionHandler and RpcProxyFactory rather than calling the server
 * method directly, so requests and replies pass through the same RPC framing
 * used by the Electron connection handler.
 */
class ChannelPipe {
    constructor() {
        this.left = new ForwardingChannel('renderer', () => {
            this.right.onCloseEmitter.fire({ reason: 'Renderer channel closed' });
        }, () => {
            const buffer = new Uint8ArrayWriteBuffer();
            buffer.onCommit(data => {
                this.right.onMessageEmitter.fire(() => new Uint8ArrayReadBuffer(data));
            });
            return buffer;
        });
        this.right = new ForwardingChannel('electron-main', () => {
            this.left.onCloseEmitter.fire({ reason: 'Electron main channel closed' });
        }, () => {
            const buffer = new Uint8ArrayWriteBuffer();
            buffer.onCommit(data => {
                this.left.onMessageEmitter.fire(() => new Uint8ArrayReadBuffer(data));
            });
            return buffer;
        });
    }
}

function connectRunService(server) {
    const pipe = new ChannelPipe();
    const handler = new RpcConnectionHandler(NotepadiaRunPath, () => server);
    handler.onConnection(pipe.right);

    const clientFactory = new RpcProxyFactory();
    clientFactory.listen(pipe.left);
    return {
        client: clientFactory.createProxy(),
        close: () => {
            pipe.left.close();
            pipe.right.close();
        }
    };
}

describe('Notepadia Run RPC transport', () => {
    it('sends a renderer request through the registered main-process handler and returns its result', async () => {
        const calls = [];
        let clearCalls = 0;
        const server = {
            async run(command, cwd) {
                calls.push({ command, cwd });
                return { launched: true, code: 0, message: 'completed' };
            },
            async clearApprovals() {
                clearCalls++;
            }
        };
        const connection = connectRunService(server);
        try {
            const result = await connection.client.run('npm test', '/workspace');
            assert.deepEqual(calls, [{ command: 'npm test', cwd: '/workspace' }]);
            assert.deepEqual(result, { launched: true, code: 0, message: 'completed' });
            await connection.client.clearApprovals();
            assert.equal(clearCalls, 1);
        } finally {
            connection.close();
        }
    });

    it('executes the main-process authorization gate when the request crosses RPC', async () => {
        let authorizationCalls = 0;
        const server = new NotepadiaRunServer({
            authorize: async (command, cwd) => {
                authorizationCalls++;
                assert.equal(command, 'unapproved-command');
                assert.equal(cwd, path.resolve('/workspace'));
                return false;
            }
        });
        const connection = connectRunService(server);
        try {
            const result = await connection.client.run('unapproved-command', '/workspace');
            assert.deepEqual(result, { launched: false, message: 'The command was not approved.' });
            assert.equal(authorizationCalls, 1);
        } finally {
            connection.close();
        }
    });

    it('propagates main-process handler errors back through the RPC proxy', async () => {
        const connection = connectRunService({
            async run() {
                throw new Error('main handler failed');
            }
        });
        try {
            await assert.rejects(connection.client.run('npm test'), /main handler failed/);
        } finally {
            connection.close();
        }
    });
});
