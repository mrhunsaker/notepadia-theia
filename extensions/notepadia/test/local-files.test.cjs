'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    splitName,
    uniqueName,
    suggestedSaveName,
    classifyPickerError,
    LOCAL_FILE_PICKER_TYPES,
    DEFAULT_PICKER_START_DIRECTORY,
    resolveDialogFolder,
    isUriWithinWorkspace,
    pickerStartIn,
    sameFileVersion,
    hasFileVersionMetadata
} = require('../lib/common/local-files.js');

describe('splitName', () => {
    it('splits a name with an extension', () => {
        assert.deepEqual(splitName('notes.txt'), { base: 'notes', extension: '.txt' });
    });
    it('splits on the last dot only', () => {
        assert.deepEqual(splitName('archive.tar.gz'), { base: 'archive.tar', extension: '.gz' });
    });
    it('treats a leading-dot name as all base', () => {
        assert.deepEqual(splitName('.gitignore'), { base: '.gitignore', extension: '' });
    });
    it('gives an extensionless name no extension', () => {
        assert.deepEqual(splitName('Makefile'), { base: 'Makefile', extension: '' });
    });
    it('ignores directory separators', () => {
        assert.deepEqual(splitName('C:\\Users\\me\\notes.md'), { base: 'notes', extension: '.md' });
        assert.deepEqual(splitName('/home/me/notes.md'), { base: 'notes', extension: '.md' });
    });
});

describe('uniqueName', () => {
    const none = () => false;

    it('keeps the real file name when it is free', () => {
        assert.equal(uniqueName('notes.txt', none), 'notes.txt');
    });
    it('numbers the first collision off the base name', () => {
        const taken = n => n === 'notes.txt';
        assert.equal(uniqueName('notes.txt', taken), 'notes (2).txt');
    });
    it('keeps counting while names are taken', () => {
        const taken = new Set(['notes.txt', 'notes (2).txt', 'notes (3).txt']);
        assert.equal(uniqueName('notes.txt', n => taken.has(n)), 'notes (4).txt');
    });
    it('numbers extensionless names too', () => {
        const taken = n => n === 'Makefile';
        assert.equal(uniqueName('Makefile', taken), 'Makefile (2)');
    });
});

describe('suggestedSaveName', () => {
    it('suggests the tab name', () => {
        assert.equal(suggestedSaveName('notes.txt'), 'notes.txt');
    });
    it('reduces a full path to its leaf', () => {
        assert.equal(suggestedSaveName('C:\\Users\\me\\notes.md'), 'notes.md');
        assert.equal(suggestedSaveName('/srv/workspace/app.js'), 'app.js');
    });
    it('falls back to a Notepad++ style name when there is none', () => {
        assert.equal(suggestedSaveName(undefined), 'new 1.txt');
        assert.equal(suggestedSaveName(''), 'new 1.txt');
        assert.equal(suggestedSaveName('   '), 'new 1.txt');
    });
});

describe('classifyPickerError', () => {
    it('treats AbortError as a cancellation, not a failure', () => {
        assert.equal(classifyPickerError(new DOMException('The user aborted a request.', 'AbortError')), 'cancelled');
    });
    it('treats a message-less NotAllowedError as a dismissal', () => {
        // Chromium throws this when the picker is closed.
        assert.equal(classifyPickerError({ name: 'NotAllowedError', message: '' }), 'cancelled');
    });
    it('treats a NotAllowedError naming the permission as a refusal', () => {
        assert.equal(
            classifyPickerError({ name: 'NotAllowedError', message: 'Read/write permission denied.' }),
            'denied'
        );
    });
    it('treats SecurityError as the API being unusable', () => {
        assert.equal(classifyPickerError({ name: 'SecurityError', message: 'Must be handling a user gesture.' }), 'unavailable');
    });
    it('treats an unknown error as the API being unusable', () => {
        assert.equal(classifyPickerError(new Error('boom')), 'unavailable');
        assert.equal(classifyPickerError(undefined), 'unavailable');
        assert.equal(classifyPickerError('nope'), 'unavailable');
    });
});

describe('LOCAL_FILE_PICKER_TYPES', () => {
    it('offers text and source files, then everything', () => {
        assert.equal(LOCAL_FILE_PICKER_TYPES.length, 2);
        assert.ok(LOCAL_FILE_PICKER_TYPES[0].accept['text/plain'].includes('.txt'));
        assert.deepEqual(LOCAL_FILE_PICKER_TYPES[1].accept, { '*/*': ['.'] });
    });
});

describe('resolveDialogFolder (I1)', () => {
    it('falls back to home when the caller names no folder', () => {
        assert.equal(resolveDialogFolder(undefined, 'file:///home/me'), 'file:///home/me');
    });
    it('keeps an explicit folder instead of redirecting it to home', () => {
        assert.equal(resolveDialogFolder('file:///workspace', 'file:///home/me'), 'file:///workspace');
    });
    it('leaves the dialog default in place when home is unknown', () => {
        assert.equal(resolveDialogFolder(undefined, undefined), undefined);
    });
});

describe('isUriWithinWorkspace (BUG-005)', () => {
    it('accepts the workspace root itself', () => {
        assert.equal(isUriWithinWorkspace('file:///srv/ws', 'file:///srv/ws'), true);
    });

    it('accepts descendants when the workspace is the filesystem root', () => {
        assert.equal(isUriWithinWorkspace('file:///notes.txt', 'file:///'), true);
        assert.equal(isUriWithinWorkspace('file:///nested/notes.txt', 'file:///'), true);
    });
    it('accepts a file beneath the workspace, normalising a trailing slash', () => {
        assert.equal(isUriWithinWorkspace('file:///srv/ws/notes.txt', 'file:///srv/ws/'), true);
    });
    it('rejects a sibling whose name merely shares the root prefix', () => {
        assert.equal(isUriWithinWorkspace('file:///srv/ws-other/notes.txt', 'file:///srv/ws'), false);
    });
    it('rejects a path outside the workspace', () => {
        assert.equal(isUriWithinWorkspace('file:///tmp/notes.txt', 'file:///srv/ws'), false);
    });
    it('rejects a different scheme or authority', () => {
        assert.equal(isUriWithinWorkspace('untitled:notes.txt', 'file:///srv/ws'), false);
        assert.equal(isUriWithinWorkspace('file://other/srv/ws/notes.txt', 'file:///srv/ws'), false);
    });
    it('refuses a root without a path', () => {
        assert.equal(isUriWithinWorkspace('file:///notes.txt', 'file://'), false);
    });
    it('ignores query and fragment when comparing paths', () => {
        assert.equal(isUriWithinWorkspace('file:///srv/ws/notes.txt?x=1#frag', 'file:///srv/ws'), true);
    });
    it('resolves dot segments before comparing so a path cannot walk out', () => {
        assert.equal(isUriWithinWorkspace('file:///srv/ws/sub/../notes.txt', 'file:///srv/ws'), true);
        assert.equal(isUriWithinWorkspace('file:///srv/ws/../outside.txt', 'file:///srv/ws'), false);
    });
});

describe('pickerStartIn (I2)', () => {
    it('resumes at the remembered handle when there is one', () => {
        const remembered = { name: 'somewhere' };
        assert.deepEqual(pickerStartIn(remembered), { startIn: remembered });
    });
    it('falls back to the documented well-known directory on a first run', () => {
        assert.deepEqual(pickerStartIn(undefined), { startIn: DEFAULT_PICKER_START_DIRECTORY });
        assert.equal(DEFAULT_PICKER_START_DIRECTORY, 'documents');
        // A stored `null` is not a handle either; it must not leak through.
        assert.deepEqual(pickerStartIn(null), { startIn: 'documents' });
    });
});


describe('workspace upload overwrite version checks', () => {
    it('accepts identical provider version metadata', () => {
        const snapshot = { mtime: 100, size: 12, etag: 'v1' };
        assert.equal(sameFileVersion(snapshot, { ...snapshot }), true);
        assert.equal(hasFileVersionMetadata(snapshot), true);
    });

    it('detects a changed etag even when the file size is unchanged', () => {
        assert.equal(
            sameFileVersion(
                { mtime: 100, size: 12, etag: 'v1' },
                { mtime: 101, size: 12, etag: 'v2' }
            ),
            false
        );
    });

    it('treats appearance, disappearance and unknown metadata as changed', () => {
        assert.equal(sameFileVersion(undefined, undefined), true);
        assert.equal(sameFileVersion(undefined, { mtime: 100, size: 12, etag: 'v1' }), false);
        assert.equal(sameFileVersion({ mtime: 100, size: 12, etag: 'v1' }, undefined), false);
        assert.equal(sameFileVersion({}, {}), false);
        assert.equal(hasFileVersionMetadata({}), false);
        assert.equal(hasFileVersionMetadata({ etag: 'v1' }), false);
        assert.equal(hasFileVersionMetadata({ mtime: 100, size: 12 }), false);
    });
});
