/**
 * Pure helpers behind the browser-only "open and save files on the user's own
 * computer" flow (WS-D / D1).
 *
 * Notepad++ always means the user's own disk when it says Open and Save. A
 * browser-hosted Theia cannot: the app is served by a remote server, so
 * `file://` does not exist and File > Open only ever browsed the SERVER's
 * workspace. These helpers hold the name arithmetic and the error
 * classification for the two routes that bridge the gap:
 *
 *   - `window.showOpenFilePicker` / `window.showSaveFilePicker`
 *     (File System Access API, Chromium only), and
 *   - a hidden `<input type="file">` plus a Blob download, which is what
 *     Firefox and Safari get.
 *
 * They are deliberately free of Theia and DOM types so the naming rules and
 * the abort/permission triage can be unit tested directly.
 */

export interface SplitName {
    /** The name without its extension, e.g. `notes` for `notes.txt`. */
    readonly base: string;
    /** The extension including the leading dot, or an empty string. */
    readonly extension: string;
}

/**
 * Splits a file name into base and extension. A leading dot marks a dotfile
 * (`.gitignore` keeps its whole name as the base) and a name with no dot has no
 * extension, so `Makefile` is never rewritten to `Makefile.`.
 */
export function splitName(name: string): SplitName {
    const trimmed = name.replace(/\\/g, '/');
    const leaf = trimmed.slice(trimmed.lastIndexOf('/') + 1);
    const dot = leaf.lastIndexOf('.');
    if (dot <= 0) {
        return { base: leaf, extension: '' };
    }
    return { base: leaf.slice(0, dot), extension: leaf.slice(dot) };
}

/**
 * Produces the tab name for a file opened from the user's computer, keeping
 * the real file name visible in the tab and the status bar.
 *
 * A second `notes.txt` must not collide with the first, so the first collision
 * becomes `notes (2).txt` and so on - the same shape Theia's own untitled
 * resources use. `taken` is asked about full names, not base names.
 */
export function uniqueName(desired: string, taken: (name: string) => boolean): string {
    if (!taken(desired)) {
        return desired;
    }
    const { base, extension } = splitName(desired);
    for (let counter = 2; ; counter++) {
        const candidate = `${base} (${counter})${extension}`;
        if (!taken(candidate)) {
            return candidate;
        }
    }
}

/**
 * The name offered to the save picker and used for the download fallback. It
 * comes from the tab's own file name, so a tab opened from `C:\notes.txt`
 * suggests `notes.txt` rather than a URI path.
 */
export function suggestedSaveName(fileName: string | undefined): string {
    const trimmed = (fileName ?? '').replace(/\\/g, '/').trim();
    if (!trimmed) {
        return 'new 1.txt';
    }
    const leaf = trimmed.slice(trimmed.lastIndexOf('/') + 1).trim();
    return leaf || 'new 1.txt';
}

/** The accept filter handed to `showOpenFilePicker`, text files first. */
export const LOCAL_FILE_PICKER_TYPES: ReadonlyArray<{
    description: string;
    accept: Record<string, string[]>;
}> = [
    {
        description: 'Text and source files',
        accept: {
            'text/plain': ['.txt', '.md', '.log', '.csv'],
            'text/x-csrc': ['.c', '.h'],
            'text/x-c++src': ['.cpp', '.hpp', '.cc', '.hxx'],
            'application/javascript': ['.js', '.mjs', '.cjs'],
            'application/json': ['.json', '.jsonc'],
            'text/x-python': ['.py'],
            'text/html': ['.html', '.htm', '.css'],
            'application/xml': ['.xml']
        }
    },
    {
        description: 'All files',
        accept: { '*/*': ['.'] }
    }
];

/**
 * The folder a file dialog opens in when the caller names none: the user's
 * home directory (WS-I / I1).
 *
 * Notepad++'s Open and Save As start where the user lives. Theia's file
 * dialogs, given no folder, instead resolve a working directory from whatever
 * is selected in the workspace - a folder on the SERVER - so this rule pulls
 * every dialog that passes nothing back to home. An explicit folder always
 * wins, so a caller that already names a location (the upload conflict Save
 * As, which targets the workspace) is never redirected.
 *
 * Pure so the rule is unit-tested; the contribution turns the returned URI
 * into the `FileStat` the dialog service wants. `undefined` means "leave the
 * dialog's own default in place", which is what an unset home degrades to.
 */
export function resolveDialogFolder(explicitFolderUri: string | undefined, homeUri: string | undefined): string | undefined {
    return explicitFolderUri ?? homeUri;
}

interface ComparableUri {
    scheme: string;
    authority: string;
    path: string;
}

function parseUriForComparison(uri: string): ComparableUri | undefined {
    if (typeof uri !== 'string') {
        return undefined;
    }
    const hierarchical = /^([a-z][a-z0-9+.-]*):\/\/([^/]*)([^?#]*)/i.exec(uri);
    if (hierarchical) {
        return {
            scheme: hierarchical[1].toLowerCase(),
            authority: hierarchical[2].toLowerCase(),
            path: hierarchical[3]
        };
    }
    const opaque = /^([a-z][a-z0-9+.-]*):([^?#]*)/i.exec(uri);
    return opaque ? { scheme: opaque[1].toLowerCase(), authority: '', path: opaque[2] } : undefined;
}

function normalizedUriPath(uriPath: string): string {
    let decoded = uriPath;
    try {
        decoded = decodeURIComponent(uriPath);
    } catch {
        // A malformed escape is compared literally; the caller still gets a
        // conservative answer rather than an exception.
    }
    const absolute = decoded.startsWith('/');
    const normalized: string[] = [];
    for (const segment of decoded.replace(/\\/g, '/').split('/')) {
        if (!segment || segment === '.') {
            continue;
        }
        if (segment === '..') {
            if (normalized.length && normalized[normalized.length - 1] !== '..') {
                normalized.pop();
            } else if (!absolute) {
                normalized.push(segment);
            }
            continue;
        }
        normalized.push(segment);
    }
    return (absolute ? '/' : '') + normalized.join('/');
}

/**
 * True when `candidateUri` is the workspace root itself or a path beneath it.
 *
 * The upload-conflict Save As lets the user name a file anywhere, but the
 * bytes must still land in the workspace the upload chose. Theia's `URI` has
 * `isEqualOrParent` for this, but keeping the rule on URI strings leaves this
 * module free of Theia and DOM types so it can be unit tested directly. A root
 * with no path never matches, and a sibling whose name merely shares the
 * root's prefix (`/ws-other` next to `/ws`) is rejected, and `..` segments are
 * resolved before comparing so a path cannot walk back out of the workspace.
 */
export function isUriWithinWorkspace(candidateUri: string, workspaceRootUri: string): boolean {
    const candidate = parseUriForComparison(candidateUri);
    const root = parseUriForComparison(workspaceRootUri);
    if (!candidate || !root || candidate.scheme !== root.scheme || candidate.authority !== root.authority) {
        return false;
    }
    const rootPath = normalizedUriPath(root.path);
    const candidatePath = normalizedUriPath(candidate.path);
    if (!rootPath) {
        return false;
    }
    // The filesystem root already ends in '/', so appending another slash
    // would look for '//' and reject every ordinary descendant path.
    const descendantPrefix = rootPath.endsWith('/') ? rootPath : `${rootPath}/`;
    return candidatePath === rootPath || candidatePath.startsWith(descendantPrefix);
}

/**
 * The directory `showOpenFilePicker` / `showSaveFilePicker` resume in (WS-I /
 * I2). Chromium's `startIn` accepts only a well-known directory name or a
 * `FileSystemHandle`; there is deliberately no "home" value, so a pure-browser
 * first run cannot be forced to `$HOME`. A remembered handle (the last file or
 * directory the user picked, restored from IndexedDB) wins because Chromium
 * opens the picker in that handle's own directory; with nothing remembered the
 * picker opens at `documents`, a documented approximation of "where the user
 * lives". The desktop build and the persisted handle are the routes to a
 * literal home start.
 */
export const DEFAULT_PICKER_START_DIRECTORY = 'documents';

export function pickerStartIn(remembered: unknown): { startIn: unknown } {
    return { startIn: remembered ?? DEFAULT_PICKER_START_DIRECTORY };
}

/**
 * How a File System Access API call ended.
 *
 * - `cancelled` - the user dismissed the picker. Never report it; the spec is
 *   explicit that a cancelled picker is not an error.
 * - `denied` - the browser refused write permission. Must produce a message
 *   that names the file, so the user knows what was not saved.
 * - `unavailable` - the API exists but cannot be used here (no user gesture,
 *   insecure context, not implemented). The caller falls back to the
 *   input/download route.
 */
export type PickerOutcome = 'cancelled' | 'denied' | 'unavailable';

export function classifyPickerError(error: unknown): PickerOutcome {
    if (!error || typeof error !== 'object') {
        return 'unavailable';
    }
    const name = (error as { name?: string }).name;
    if (name === 'AbortError') {
        return 'cancelled';
    }
    if (name === 'NotAllowedError') {
        // Chromium reuses NotAllowedError for a dismissed picker and for a
        // genuine permission refusal; only the refusal carries a message
        // about the permission itself.
        return mentionsPermission(error as { message?: string }) ? 'denied' : 'cancelled';
    }
    // SecurityError (no user activation / insecure context) and anything else
    // means the API is not usable right now, not that the user said no.
    return 'unavailable';
}

function mentionsPermission(error: { message?: string }): boolean {
    const message = (error.message ?? '').toLowerCase();
    return message.includes('permission') || message.includes('readwrite') || message.includes('not allowed');
}

/**
 * Reads a picked `File`/`Blob` as UTF-8 text. Wrapped so a rejected read is a
 * normal Error the contribution can report with the file's name attached.
 */
export function readFileAsText(file: Blob): Promise<string> {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsText(file);
    });
}

/** Triggers a browser download of `text` as `fileName` without a picker. */
export function downloadText(fileName: string, text: string, doc: Document = document): void {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = doc.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    doc.body.appendChild(anchor);
    try {
        anchor.click();
    } finally {
        if (anchor.parentNode) {
            anchor.parentNode.removeChild(anchor);
        }
        // Give the browser a tick to start the transfer before revoking.
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
}


/** Metadata used to detect a workspace file changing while an overwrite is pending. */
export interface FileVersionSnapshot {
    readonly mtime?: number;
    readonly size?: number;
    readonly etag?: string;
}

/**
 * Compares the provider's available version metadata. A missing file is a
 * meaningful state; an existing file without comparable metadata is unknown
 * and therefore never treated as unchanged.
 */
export function sameFileVersion(before: FileVersionSnapshot | undefined, after: FileVersionSnapshot | undefined): boolean {
    if (!before || !after) {
        return before === after;
    }
    if (!hasFileVersionMetadata(before) || !hasFileVersionMetadata(after)) {
        return false;
    }
    return before.mtime === after.mtime && before.size === after.size && before.etag === after.etag;
}

/** Whether the provider supplied every field needed by Theia's dirty-write guard. */
export function hasFileVersionMetadata(snapshot: FileVersionSnapshot | undefined): boolean {
    return !!snapshot && typeof snapshot.mtime === 'number'
        && typeof snapshot.size === 'number' && typeof snapshot.etag === 'string';
}
