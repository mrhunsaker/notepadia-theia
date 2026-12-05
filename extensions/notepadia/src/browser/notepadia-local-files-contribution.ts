import { inject, injectable } from '@theia/core/shared/inversify';
import { DisposableCollection } from '@theia/core/lib/common/disposable';
import {
    Command,
    CommandContribution,
    CommandRegistry,
    MenuContribution,
    MenuModelRegistry,
    nls
} from '@theia/core/lib/common';
import { BinaryBuffer } from '@theia/core/lib/common/buffer';
import { UNTITLED_SCHEME, UntitledResourceResolver } from '@theia/core/lib/common/resource';
import { URI } from '@theia/core/lib/common/uri';
import { EnvVariablesServer } from '@theia/core/lib/common/env-variables';
import { MessageService } from '@theia/core/lib/common/message-service';
import {
    ApplicationShell,
    CommonCommands,
    CommonMenus,
    FrontendApplicationContribution,
    OpenerService,
    open
} from '@theia/core/lib/browser';
import { NavigatableWidget } from '@theia/core/lib/browser/navigatable-types';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';
import { MonacoEditor } from '@theia/monaco/lib/browser/monaco-editor';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { FileStat } from '@theia/filesystem/lib/common/files';
import { FileDialogService } from '@theia/filesystem/lib/browser/file-dialog';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import {
    LOCAL_FILE_PICKER_TYPES,
    PickerOutcome,
    classifyPickerError,
    downloadText,
    isUriWithinWorkspace,
    hasFileVersionMetadata,
    pickerStartIn,
    readFileAsText,
    resolveDialogFolder,
    suggestedSaveName,
    sameFileVersion,
    uniqueName
} from '../common/local-files';

export namespace NotepadiaLocalFileCommands {
    /**
     * Reads a file from the user's own disk into a new tab.
     *
     * D7: this is the one and only 'Open' in the application. Notepad++'s
     * File > Open... and the toolbar's Open button both mean "my own disk", so
     * this command takes the File menu's Open slot and the toolbar button. The
     * label says which filesystem it reaches, because the server workspace is
     * a real and different place that keeps its own, differently named entry.
     */
    export const OPEN_LOCAL: Command = {
        id: 'notepadia.file.openLocal',
        label: 'Open from Computer'
    };
    /** Writes the current tab to the user's own disk, leaving the tab alone. */
    export const SAVE_LOCAL: Command = {
        id: 'notepadia.file.saveLocal',
        label: 'Save To This Computer...'
    };
    /** Copies a file from the user's own disk into the SERVER's workspace. */
    export const UPLOAD_TO_WORKSPACE: Command = {
        id: 'notepadia.file.uploadToWorkspace',
        label: 'Upload to Workspace...'
    };
}

/**
 * The subset of the File System Access API this contribution uses. Declared
 * locally so the extension compiles without the ambient DOM lib and so the
 * picker can be feature-detected (it is Chromium-only, and requires a secure
 * context).
 */
interface FileSystemAccessWindow {
    showOpenFilePicker?: (options?: unknown) => Promise<FileSystemHandleLike[]>;
    showSaveFilePicker?: (options?: unknown) => Promise<FileSystemHandleLike>;
}

interface FileSystemHandleLike {
    readonly name: string;
    getFile(): Promise<File>;
    createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }>;
}

const LOCAL_FILE_INPUT_ID = 'notepadia-local-file-input';

const PICKER_DB_NAME = 'notepadia-picker-directory';
const PICKER_DB_STORE = 'handles';
const PICKER_LAST_DIRECTORY_KEY = 'last';

/**
 * Remembers the last handle the user picked so the next browser picker resumes
 * in its directory (I2). Chromium keeps a `FileSystemHandle` in IndexedDB by
 * structured clone, which is the closest the web platform offers to "their
 * folder". Every operation is best-effort: a browser that refuses the write
 * (private mode, storage denied) or exposes no IndexedDB still opens the
 * picker at the documented fallback instead of failing the command.
 */
class LastDirectoryStore {
    protected dbPromise?: Promise<IDBDatabase | undefined>;

    protected open(): Promise<IDBDatabase | undefined> {
        if (!this.dbPromise) {
            this.dbPromise = new Promise(resolve => {
                const indexedDB = (window as unknown as { indexedDB?: IDBFactory }).indexedDB;
                if (!indexedDB) {
                    resolve(undefined);
                    return;
                }
                try {
                    const request = indexedDB.open(PICKER_DB_NAME, 1);
                    request.onupgradeneeded = () => {
                        if (!request.result.objectStoreNames.contains(PICKER_DB_STORE)) {
                            request.result.createObjectStore(PICKER_DB_STORE);
                        }
                    };
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => resolve(undefined);
                } catch {
                    resolve(undefined);
                }
            });
        }
        return this.dbPromise;
    }

    async get(): Promise<unknown> {
        const db = await this.open();
        if (!db) {
            return undefined;
        }
        return new Promise(resolve => {
            try {
                const request = db.transaction(PICKER_DB_STORE, 'readonly')
                    .objectStore(PICKER_DB_STORE)
                    .get(PICKER_LAST_DIRECTORY_KEY);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => resolve(undefined);
            } catch {
                resolve(undefined);
            }
        });
    }

    async set(handle: unknown): Promise<void> {
        const db = await this.open();
        if (!db) {
            return;
        }
        return new Promise(resolve => {
            try {
                const tx = db.transaction(PICKER_DB_STORE, 'readwrite');
                tx.objectStore(PICKER_DB_STORE).put(handle, PICKER_LAST_DIRECTORY_KEY);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
                tx.onabort = () => resolve();
            } catch {
                // A handle that cannot be cloned (or a storage refusal) leaves
                // the previous value in place; the picker still opens.
                resolve();
            }
        });
    }
}

/**
 * True in the Electron app, where Theia substitutes the native OS dialogs for
 * its web dialogs (`electronTheiaCore.useNativeElements` is only ever false
 * when `THEIA_ELECTRON_DISABLE_NATIVE_ELEMENTS=1` is force-set). Outside
 * Electron the bridge is undefined and the File System Access API / input
 * route below is the only way to the user's own disk.
 */
function usesNativeDialogs(): boolean {
    return (window as unknown as { electronTheiaCore?: { useNativeElements?: boolean } }).electronTheiaCore?.useNativeElements === true;
}

/**
 * D1 - the two storages a Notepad++ user expects, made reachable in a
 * browser-hosted app.
 *
 * Notepad++'s File > Open and File > Save always mean "my own disk". A
 * Theia served over HTTP has no such notion: the only files it can name live
 * on the SERVER, so as shipped a remote user could neither read a file off
 * their laptop nor get one back. This contribution adds the missing bridge
 * with three commands whose labels say which storage they touch:
 *
 *   Open from Computer        user's disk  -> editor tab
 *   Save To This Computer...  editor tab   -> user's disk
 *   Upload to Workspace...    user's disk  -> server workspace
 *
 * D7: the first of those is also the application's only "Open". It holds the
 * File menu's Open slot, the toolbar's Open button and Ctrl+O, because a
 * Notepad++ user pressing Ctrl+O means their own disk and nothing else. The
 * server workspace keeps its own entry, "Open from Workspace...", which says
 * which filesystem it browses.
 *
 * On Chromium the round trip is lossless: the picked `FileSystemFileHandle` is
 * kept per tab, so the ordinary Ctrl+S on a tab opened this way writes straight
 * back to the same file on the same disk instead of falling through to Theia's
 * Save As dialog. On Firefox and Safari there is no handle to keep, so the
 * `<input type="file">` route opens the file and `Save To This Computer...`
 * degrades to a browser download.
 *
 * In the Electron app the user's disk is the backend's own disk, so this
 * contribution drops the browser pickers entirely (G5): every picker here is
 * the native OS dialog Theia substitutes for its web dialog, picked files open
 * as real `file://` editor tabs whose Ctrl+S writes straight back to the same
 * file, and uploads read the picked files straight off disk.
 */
@injectable()
export class NotepadiaLocalFilesContribution implements CommandContribution, MenuContribution, FrontendApplicationContribution {

    protected readonly handles = new Map<string, FileSystemHandleLike>();
    protected readonly toDispose = new DisposableCollection();

    /** The last directory the browser picker resumed in (I2). */
    protected readonly lastDirectory = new LastDirectoryStore();

    constructor(
        @inject(UntitledResourceResolver) protected readonly untitledResolver: UntitledResourceResolver,
        @inject(OpenerService) protected readonly openerService: OpenerService,
        @inject(EditorManager) protected readonly editorManager: EditorManager,
        @inject(FileService) protected readonly fileService: FileService,
        @inject(FileDialogService) protected readonly fileDialogService: FileDialogService,
        @inject(WorkspaceService) protected readonly workspaceService: WorkspaceService,
        @inject(EnvVariablesServer) protected readonly envVariablesServer: EnvVariablesServer,
        @inject(MessageService) protected readonly messageService: MessageService,
        @inject(ApplicationShell) protected readonly shell: ApplicationShell
    ) { }

    onStart(): void {
        this.toDispose.push(this.shell.onDidRemoveWidget(widget => {
            if (!NavigatableWidget.is(widget)) {
                return;
            }
            const uri = NavigatableWidget.getUri(widget);
            if (uri) {
                this.handles.delete(uri.toString());
            }
        }));
    }

    onStop(): void {
        this.toDispose.dispose();
        this.handles.clear();
    }

    // ---------------------------------------------------------------- commands

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(NotepadiaLocalFileCommands.OPEN_LOCAL, {
            execute: () => this.openFromThisComputer()
        });
        commands.registerCommand(NotepadiaLocalFileCommands.SAVE_LOCAL, {
            isEnabled: () => this.currentTarget() !== undefined,
            execute: () => this.saveToThisComputer()
        });
        commands.registerCommand(NotepadiaLocalFileCommands.UPLOAD_TO_WORKSPACE, {
            execute: () => this.uploadToWorkspace()
        });

        // Ctrl+S on a tab that came from the user's own disk must go back to
        // that file, not to the server workspace. `registerHandler` puts this
        // handler first in the chain, so reporting it disabled for every other
        // tab hands the command straight on to Theia's own save handler -
        // workspace files and plain untitled documents keep their behaviour.
        commands.registerHandler(CommonCommands.SAVE.id, {
            isEnabled: () => this.currentTarget()?.handle !== undefined,
            execute: async () => {
                const target = this.currentTarget();
                if (!target?.handle) {
                    return;
                }
                await this.writeThroughHandle(target);
            }
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        const file = [...CommonMenus.FILE];
        // D7: "Open from Computer" occupies the 0b slot Notepad++ gives Open...
        // and opens the user's own disk through a file picker. The two entries
        // under it are the other two places a file can come from or go to, and
        // each one names the filesystem it touches, because "Open" alone is
        // spent and must never mean two different things.
        menus.registerMenuAction(file, {
            commandId: NotepadiaLocalFileCommands.OPEN_LOCAL.id,
            label: 'Open from Computer',
            order: '0b'
        });
        menus.registerMenuAction(file, {
            commandId: NotepadiaLocalFileCommands.UPLOAD_TO_WORKSPACE.id,
            label: 'Upload to Workspace...',
            order: '0b.2'
        });
        // The local-disk write sits next to Save / Save As, which both mean the
        // server workspace.
        menus.registerMenuAction(file, {
            commandId: NotepadiaLocalFileCommands.SAVE_LOCAL.id,
            label: 'Save To This Computer...',
            order: '0e.1'
        });
    }

    // ----------------------------------------------------------------- dialogs

    /**
     * The folder a native/web Theia file dialog opens in (I1).
     *
     * An explicit folder wins, so a caller that already names a location is
     * never redirected. Otherwise the user's home directory is resolved from
     * `EnvVariablesServer.getHomeDirUri()` and passed as the dialog's root, so
     * Open from Computer, Save To This Computer... and Upload to Workspace...
     * all start at home no matter what is selected in the workspace. If the
     * platform reports no home (or it cannot be resolved) the dialog keeps its
     * own default rather than failing.
     */
    protected async dialogFolder(explicit?: FileStat): Promise<FileStat | undefined> {
        if (explicit) {
            return explicit;
        }
        try {
            const uri = resolveDialogFolder(undefined, await this.envVariablesServer.getHomeDirUri());
            return uri ? await this.fileService.resolve(new URI(uri)) : undefined;
        } catch {
            return undefined;
        }
    }

    // ------------------------------------------------------------------- open

    /**
     * Opens one or more files from the user's own disk, each in its own tab
     * named after the real file. When a `FileSystemFileHandle` is available it
     * is remembered for the tab so Save writes back to that same file.
     */
    protected async openFromThisComputer(): Promise<void> {
        if (usesNativeDialogs()) {
            await this.openFromThisComputerNative();
            return;
        }
        const picked = await this.pickLocalFiles();
        if (picked === undefined) {
            return;
        }
        if (picked.length === 0) {
            return;
        }
        for (const file of picked) {
            await this.openLocalText(file.name, file.text, file.handle);
        }
    }

    /**
     * The Electron route for Open from Computer: the app's own disk IS the
     * backend's disk, so the native dialog hands back real `file://` URIs.
     * Those open as ordinary editor tabs whose Ctrl+S writes straight back to
     * the same file, which is the desktop behaviour Notepad++ users expect,
     * so no File System Access handle has to be remembered.
     */
    protected async openFromThisComputerNative(): Promise<void> {
        const uris = await this.pickLocalUris('Open');
        if (!uris || uris.length === 0) {
            return;
        }
        for (const uri of uris) {
            await open(this.openerService, uri);
        }
    }

    /**
     * Native open dialog returning real file URIs (Electron only).
     */
    protected async pickLocalUris(openLabel: string): Promise<URI[] | undefined> {
        const result = await this.fileDialogService.showOpenDialog({
            title: 'Open from Computer',
            openLabel,
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: true
        }, await this.dialogFolder());
        if (!result) {
            return undefined;
        }
        return Array.isArray(result) ? result : [result];
    }

    /**
     * The Electron route for the pick in Upload to Workspace...: the native
     * dialog selects the files and the file service reads them; the rest of
     * the upload flow is the same as the browser's.
     */
    protected async pickLocalFilesViaNativeDialog(): Promise<Array<{ name: string; text: string }> | undefined> {
        const uris = await this.pickLocalUris('Upload');
        if (!uris || uris.length === 0) {
            return undefined;
        }
        const files: Array<{ name: string; text: string }> = [];
        for (const uri of uris) {
            const content = await this.fileService.readFile(uri);
            files.push({ name: uri.path.base, text: content.value.toString() });
        }
        return files;
    }

    protected async pickLocalFiles(): Promise<Array<{ name: string; text: string; handle?: FileSystemHandleLike }> | undefined> {
        const picker = (window as unknown as FileSystemAccessWindow).showOpenFilePicker;
        if (typeof picker === 'function') {
            try {
                const handles = await picker.call(window, {
                    multiple: true,
                    types: LOCAL_FILE_PICKER_TYPES,
                    ...pickerStartIn(await this.lastDirectory.get())
                });
                // Remember the first pick so the next open resumes in the same
                // directory (I2); the platform withholds the folder, so the
                // handle itself is the only durable pointer to it.
                if (handles?.[0]) {
                    await this.lastDirectory.set(handles[0]);
                }
                const files: Array<{ name: string; text: string; handle?: FileSystemHandleLike }> = [];
                for (const handle of handles ?? []) {
                    const file = await handle.getFile();
                    files.push({ name: file.name, text: await readFileAsText(file), handle });
                }
                return files;
            } catch (error) {
                if (classifyPickerError(error) === 'cancelled') {
                    return undefined;
                }
                // The API exists but did not work (insecure context, no user
                // activation, ...). Degrade to the input route rather than
                // failing the command.
            }
        }
        return this.pickLocalFilesViaInput();
    }

    /**
     * The Firefox / Safari route: a hidden `<input type="file" multiple>`.
     * Returns undefined when the user dismisses the OS dialog, which browsers
     * report either through a `cancel` event or by simply never firing
     * `change`; the input is reused so a dismissal does not leak elements.
     */
    protected pickLocalFilesViaInput(): Promise<Array<{ name: string; text: string }> | undefined> {
        const existing = document.getElementById(LOCAL_FILE_INPUT_ID) as HTMLInputElement | null;
        if (existing) {
            existing.remove();
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.id = LOCAL_FILE_INPUT_ID;
        input.setAttribute('aria-hidden', 'true');
        input.tabIndex = -1;
        input.style.display = 'none';
        document.body.appendChild(input);

        return new Promise(resolve => {
            let settled = false;
            let focusTimer: ReturnType<typeof setTimeout> | undefined;
            const cleanup = (): void => {
                input.removeEventListener('change', onChange);
                input.removeEventListener('cancel', onCancel);
                window.removeEventListener('focus', onWindowFocus);
                if (focusTimer !== undefined) {
                    clearTimeout(focusTimer);
                    focusTimer = undefined;
                }
                if (input.parentNode) {
                    input.parentNode.removeChild(input);
                }
            };
            const finish = (files: File[] | undefined): void => {
                if (settled) {
                    return;
                }
                settled = true;
                cleanup();
                if (!files || files.length === 0) {
                    resolve(undefined);
                    return;
                }
                Promise.all(Array.from(files).map(async file => ({
                    name: file.name,
                    text: await readFileAsText(file)
                }))).then(resolve, () => resolve(undefined));
            };
            const onChange = (): void => finish(input.files ? Array.from(input.files) : undefined);
            const onCancel = (): void => finish(undefined);
            const onWindowFocus = (): void => {
                // Some browsers/platforms emit neither change nor cancel when
                // the native picker is dismissed. Returning focus is the
                // remaining signal; defer one task so a real change event wins.
                focusTimer = setTimeout(() => {
                    focusTimer = undefined;
                    finish(input.files ? Array.from(input.files) : undefined);
                }, 0);
            };
            input.addEventListener('change', onChange);
            input.addEventListener('cancel', onCancel);
            window.addEventListener('focus', onWindowFocus);
            input.click();
        });
    }

    /**
     * Seeds an untitled resource with the file's text and opens it. The tab is
     * named after the real file (deduplicated against the tabs already open)
     * so the tab bar and the status bar show `notes.txt`, not `new 1`.
     */
    protected async openLocalText(name: string, text: string, handle?: FileSystemHandleLike): Promise<void> {
        const uri = this.untitledUriFor(name);
        await this.untitledResolver.createUntitledResource(text, '', uri);
        if (handle) {
            this.handles.set(uri.toString(), handle);
        }
        await open(this.openerService, uri);
    }

    protected untitledUriFor(name: string): URI {
        const taken = (candidate: string): boolean =>
            this.untitledResolver.has(new URI().resolve(candidate).withScheme(UNTITLED_SCHEME));
        return new URI().resolve(uniqueName(name, taken)).withScheme(UNTITLED_SCHEME);
    }

    // ------------------------------------------------------------------- save

    /**
     * Writes the current tab to the user's own disk without changing the tab.
     * Uses `showSaveFilePicker` where available and a Blob download
     * everywhere else.
     */
    protected async saveToThisComputer(): Promise<void> {
        const target = this.currentTarget();
        if (!target) {
            this.messageService.warn(nls.localize('notepadia/localFiles/nothingToSave', 'Open a document first.'));
            return;
        }
        if (usesNativeDialogs()) {
            await this.saveToThisComputerNative(target);
            return;
        }
        if (target.handle) {
            await this.writeThroughHandle(target);
            return;
        }
        const name = suggestedSaveName(target.name);
        const outcome = await this.pickSaveTarget(target, name);
        if (outcome === 'cancelled') {
            return;
        }
        if (outcome === 'saved') {
            this.messageService.info(nls.localize('notepadia/localFiles/savedTo', 'Saved {0} to your computer.', target.name));
            return;
        }
        if (outcome !== 'unavailable') {
            // The dialog was shown and the write failed; say so instead of
            // silently falling through to a download the user never asked for.
            this.reportWriteFailure(target, outcome);
            return;
        }
        // No picker to show: hand the bytes to the browser instead, which is
        // the Firefox / Safari route.
        downloadText(name, target.text);
    }

    /**
     * The Electron route for Save To This Computer...: the native save dialog
     * returns a real `file://` path the app's backend can write directly. Like
     * the browser route, the tab itself is left alone.
     */
    protected async saveToThisComputerNative(target: LocalTarget): Promise<void> {
        const uri = await this.fileDialogService.showSaveDialog({
            title: 'Save To This Computer...',
            inputValue: suggestedSaveName(target.name)
        }, await this.dialogFolder());
        if (!uri) {
            return;
        }
        try {
            await this.fileService.writeFile(uri, BinaryBuffer.fromString(target.text));
            this.messageService.info(nls.localize('notepadia/localFiles/savedTo', 'Saved {0} to your computer.', target.name));
        } catch {
            this.messageService.error(nls.localize(
                'notepadia/localFiles/saveFailed',
                'Could not write {0} to your computer. It may have been moved, renamed or locked.',
                target.name
            ));
        }
    }

    /**
     * Shows the OS save dialog. The picked handle is remembered against the
     * tab that was current when the dialog opened, so Save and Ctrl+S on that
     * tab keep writing to the same file afterwards.
     */
    protected async pickSaveTarget(target: LocalTarget, suggested: string): Promise<'saved' | PickerOutcome> {
        const picker = (window as unknown as FileSystemAccessWindow).showSaveFilePicker;
        if (typeof picker !== 'function') {
            return 'unavailable';
        }
        try {
            const handle = await picker.call(window, {
                suggestedName: suggested,
                ...pickerStartIn(await this.lastDirectory.get())
            });
            if (!handle) {
                return 'cancelled';
            }
            const writable = await handle.createWritable();
            await writable.write(target.text);
            await writable.close();
            this.handles.set(target.uri.toString(), handle);
            await this.markHandleTargetClean(target.uri, target.text);
            await this.lastDirectory.set(handle);
            return 'saved';
        } catch (error) {
            return classifyPickerError(error);
        }
    }

    /**
     * Ctrl+S / Save To on a tab that still owns its original file handle.
     *
     * A handle that was granted at open time can still be revoked later
     * (the user removes the grant, the file is moved, the tab is restored
     * after a reboot), and `createWritable()` then throws. That has to read
     * as "Notepad++ could not write that file", naming the file, instead of
     * escaping as an unhandled rejection from a keybinding.
     */
    protected async writeThroughHandle(target: LocalTarget): Promise<'written' | PickerOutcome> {
        try {
            const writable = await target.handle!.createWritable();
            await writable.write(target.text);
            await writable.close();
        } catch (error) {
            const outcome = classifyPickerError(error);
            // A silent outcome here would leave the user believing a file was
            // saved when it was not, so only a genuine cancellation is quiet.
            if (outcome !== 'cancelled') {
                this.reportWriteFailure(target, outcome);
            }
            return outcome;
        }
        // Only a completed write clears the dirty flag; a denied or failed one
        // leaves the tab dirty so the user can retry or save somewhere else.
        await this.markHandleTargetClean(target.uri, target.text);
        this.messageService.info(nls.localize(
            'notepadia/localFiles/savedBack',
            'Saved {0} to your computer.',
            target.name
        ));
        return 'written';
    }

    /**
     * Clears Theia's dirty state for a tab whose bytes were just written
     * through a File System Access handle. A soft `revert` only resets the
     * save state: the model text and its undo history stay untouched, which is
     * what an external write needs. The write has already resolved by the time
     * this runs, so a failure to synchronise the flag must not be reported as
     * a save failure.
     */
    protected async markHandleTargetClean(uri: URI, savedText: string): Promise<void> {
        const editor = this.editorManager.all.find(widget =>
            NavigatableWidget.getUri(widget)?.toString() === uri.toString());
        const model = editor ? MonacoEditor.get(editor)?.getControl()?.getModel() : undefined;
        // The handle write may have taken long enough for the user to edit
        // again. Only clear dirty state when the live buffer still matches the
        // exact snapshot that was successfully written to disk.
        if (!editor || !editor.saveable.dirty || !model || model.getValue() !== savedText) {
            return;
        }
        try {
            await editor.saveable.revert?.({ soft: true });
        } catch {
            // The bytes reached the user's disk; the tab indicator is cosmetic
            // next to that and must not turn a successful save into an error.
        }
    }

    protected reportWriteFailure(target: LocalTarget, outcome: PickerOutcome): void {
        if (outcome === 'denied') {
            this.messageService.error(nls.localize(
                'notepadia/localFiles/permissionDenied',
                'Notepadia was not allowed to write {0}. Allow access to that file and try again.',
                target.name
            ));
        } else {
            this.messageService.error(nls.localize(
                'notepadia/localFiles/saveFailed',
                'Could not write {0} to your computer. It may have been moved, renamed or locked.',
                target.name
            ));
        }
    }

    // --------------------------------------------------------------- upload

    /**
     * Copies a file from the user's own disk into the server workspace, where
     * the explorer, the search backend and every other workspace-aware feature
     * can see it. This is the missing counterpart of Theia's own
     * `file.upload`, which is only enabled when a node is selected in the
     * Files tree and is therefore a dead entry in the File menu.
     */
    protected async uploadToWorkspace(): Promise<void> {
        const picked = usesNativeDialogs()
            ? await this.pickLocalFilesViaNativeDialog()
            : await this.pickLocalFiles();
        if (!picked || picked.length === 0) {
            return;
        }
        const root = await this.workspaceService.tryGetRoots();
        const first = root?.[0];
        if (!first) {
            this.messageService.warn(nls.localize(
                'notepadia/localFiles/noWorkspace',
                'No folder is open on the server, so there is nowhere to upload to.'
            ));
            return;
        }
        for (const file of picked) {
            const destination = first.resource.resolve(file.name);
            try {
                const conflict = await this.fileService.exists(destination);
                let target: URI | undefined = destination;
                let approvedStat = conflict ? await this.resolveUploadTarget(destination) : undefined;
                if (conflict) {
                    // Re-open the save dialog if the selected target changes
                    // while the user is confirming an overwrite. The dialog's
                    // choice remains constrained to the workspace.
                    while (target) {
                        const confirmed = await this.fileDialogService.showSaveDialog({
                            title: `Upload ${file.name} to the workspace`,
                            inputValue: file.name
                        }, await this.dialogFolder(first));
                        if (!confirmed) {
                            target = undefined;
                            break;
                        }
                        if (isUriWithinWorkspace(confirmed.toString(), first.resource.toString())) {
                            target = confirmed;
                        } else {
                            await this.messageService.warn(nls.localize(
                                'notepadia/localFiles/conflictOutsideWorkspace',
                                'The chosen file is outside the server workspace, so {0} will be uploaded to its original destination instead.',
                                file.name
                            ));
                            target = destination;
                        }

                        const selectedStat = await this.resolveUploadTarget(target);
                        if (target.toString() === destination.toString()) {
                            if (!sameFileVersion(approvedStat, selectedStat)) {
                                if (selectedStat && !hasFileVersionMetadata(selectedStat)) {
                                    await this.messageService.warn(
                                        `Could not verify whether ${file.name} changed while you were confirming the overwrite. The upload was cancelled.`);
                                    target = undefined;
                                    break;
                                }
                                approvedStat = selectedStat;
                                const action = await this.messageService.warn(
                                    `${file.name} changed while you were confirming the overwrite. Review the updated file before replacing it.`,
                                    'Review updated file',
                                    'Cancel upload'
                                );
                                if (action === 'Review updated file') {
                                    continue;
                                }
                                target = undefined;
                                break;
                            }
                            approvedStat = selectedStat;
                            break;
                        }

                        if (selectedStat) {
                            if (!hasFileVersionMetadata(selectedStat)) {
                                await this.messageService.warn(
                                    `Could not verify whether the selected file for ${file.name} changed. The upload was cancelled.`);
                                target = undefined;
                                break;
                            }
                            const action = await this.messageService.warn(
                                `The selected workspace file already exists. Replace it with ${file.name}?`,
                                'Replace this file',
                                'Choose another file',
                                'Cancel upload'
                            );
                            if (action === 'Choose another file') {
                                continue;
                            }
                            if (action !== 'Replace this file') {
                                target = undefined;
                                break;
                            }
                            const afterConfirmation = await this.resolveUploadTarget(target);
                            if (!sameFileVersion(selectedStat, afterConfirmation)) {
                                if (afterConfirmation && !hasFileVersionMetadata(afterConfirmation)) {
                                    await this.messageService.warn(
                                        'The selected file changed and its current version cannot be verified. The upload was cancelled.');
                                    target = undefined;
                                    break;
                                }
                                approvedStat = afterConfirmation;
                                const review = await this.messageService.warn(
                                    'The selected file changed during confirmation. Review its updated state before replacing it.',
                                    'Review updated file',
                                    'Cancel upload'
                                );
                                if (review === 'Review updated file') {
                                    continue;
                                }
                                target = undefined;
                                break;
                            }
                            approvedStat = afterConfirmation;
                            break;
                        }

                        approvedStat = undefined;
                        break;
                    }
                }
                if (!target) {
                    continue;
                }
                if (!approvedStat) {
                    // A file can appear after the initial exists() check even
                    // when no conflict was present at the start of the upload.
                    // Do not let createFile's own preflight be the only signal:
                    // ask before replacing it and compare its version again.
                    const appearedStat = await this.resolveUploadTarget(target);
                    if (appearedStat) {
                        if (!hasFileVersionMetadata(appearedStat)) {
                            await this.messageService.warn(
                                `A file appeared at the upload destination, but its version cannot be verified. The upload was cancelled.`);
                            continue;
                        }
                        const action = await this.messageService.warn(
                            `A file appeared at the upload destination while ${file.name} was being uploaded. Replace it?`,
                            'Review and replace',
                            'Cancel upload'
                        );
                        if (action !== 'Review and replace') {
                            continue;
                        }
                        const afterConfirmation = await this.resolveUploadTarget(target);
                        if (!sameFileVersion(appearedStat, afterConfirmation)) {
                            await this.messageService.warn(
                                'The upload destination changed during confirmation. No file was replaced; retry the upload to review its current state.');
                            continue;
                        }
                        approvedStat = afterConfirmation;
                    }
                }
                if (approvedStat) {
                    // Theia's FileService uses mtime + etag as a dirty-write
                    // guard. This narrows the final race; it is not an atomic
                    // compare-and-swap for every filesystem provider.
                    await this.fileService.writeFile(target, BinaryBuffer.fromString(file.text), {
                        mtime: approvedStat.mtime,
                        etag: approvedStat.etag
                    });
                } else {
                    // createFile refuses a destination that already exists at
                    // its own preflight check rather than intentionally replacing it.
                    await this.fileService.createFile(target, BinaryBuffer.fromString(file.text));
                }
                await open(this.openerService, target);
                this.messageService.info(nls.localize(
                    'notepadia/localFiles/uploaded',
                    'Uploaded {0} to the server workspace.',
                    target.path.base
                ));
            } catch (error) {
                this.messageService.error(nls.localize(
                    'notepadia/localFiles/uploadFailed',
                    'Could not upload {0} to the workspace: {1}',
                    file.name,
                    String(error)
                ));
            }
        }
    }

    // ----------------------------------------------------------------- shared

    protected async resolveUploadTarget(uri: URI): Promise<import('@theia/filesystem/lib/common/files').FileStat | undefined> {
        if (!await this.fileService.exists(uri)) {
            return undefined;
        }
        return this.fileService.resolve(uri, { resolveMetadata: true });
    }

    protected currentTarget(): LocalTarget | undefined {
        const editor = this.editorManager.currentEditor;
        if (!editor) {
            return undefined;
        }
        const uri = NavigatableWidget.getUri(editor);
        const model = MonacoEditor.get(editor)?.getControl()?.getModel();
        if (!uri || !model) {
            return undefined;
        }
        // `uri.path` is a Theia Path, so `toBaseName()` is the tab's file name
        // for both workspace files and untitled tabs named after a local file.
        const name = uri.path.base;
        return {
            uri,
            name,
            text: model.getValue(),
            handle: this.handles.get(uri.toString())
        };
    }
}

interface LocalTarget {
    readonly uri: URI;
    readonly name: string;
    readonly text: string;
    readonly handle?: FileSystemHandleLike;
}
