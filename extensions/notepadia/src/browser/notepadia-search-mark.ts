import { inject, injectable } from '@theia/core/shared/inversify';
import { ApplicationShell } from '@theia/core/lib/browser';
import { DisposableCollection } from '@theia/core/lib/common/disposable';
import * as monaco from '@theia/monaco-editor-core';
import { FrontendApplication, FrontendApplicationContribution } from '@theia/core/lib/browser';
import {
    Command,
    CommandContribution,
    CommandRegistry
} from '@theia/core/lib/common/command';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';
import { EditorWidget } from '@theia/editor/lib/browser/editor-widget';
import { MonacoEditor } from '@theia/monaco/lib/browser/monaco-editor';
import { resolveSearch, type NotepadiaSearchMode as SearchMode } from '../common/find-options';
import { NotepadiaFindState } from './notepadia-find-state';

/**
 * Notepad++ style Search > Mark: color every occurrence of the current
 * search term in the document (configurable palette of 5 styles, explicit
 * style slots exposed in the Find dialog's Mark tab), clear them, or extend
 * the selection to the next occurrence. The dialog's Search Mode radios
 * (Normal / Extended / Regular expression) make the term interpret \n, \t,
 * \r, \\ literals (Notepad++ escape mode), applied to Mark / Mark All /
 * Select and Find Next.
 */
export namespace NotepadiaSearchMarkCommands {
    export const MARK: Command = { id: 'notepadia.search.mark', label: 'Mark' };
    export const MARK_ALL: Command = { id: 'notepadia.search.markAll', label: 'Mark All' };
    export const CLEAR: Command = { id: 'notepadia.search.clearMarks', label: 'Clear Marks' };
    export const SELECT_FIND_NEXT: Command = { id: 'notepadia.search.selectFindNext', label: 'Select and Find Next' };
    export const EXTENDED_MODE: Command = { id: 'notepadia.search.extendedMode', label: 'Use Extended Search Mode' };
    export const MODE_NORMAL: Command = { id: 'notepadia.search.mode.normal', label: 'Search Mode: Normal' };
    export const MODE_EXTENDED: Command = { id: 'notepadia.search.mode.extended', label: 'Search Mode: Extended' };
    export const MODE_REGEX: Command = { id: 'notepadia.search.mode.regex', label: 'Search Mode: Regular Expression' };
}

export type { NotepadiaSearchMode as SearchMode } from '../common/find-options';

/**
 * Term transformation used by every Mark-family action, mirroring Notepad++'s
 * search mode radio group. The radio lives in the Find dialog (B2) and the
 * Mark submenu, both of which keep `NotepadiaSearchMode` in sync; `resolveSearch`
 * (src/common/find-options.ts) applies the mode so the dialog and the Mark
 * commands can never drift apart.
 */

// Class-name slot palette; the colors live in style/notepadia-marks.css so no
// TypeScript file carries a hard-coded color string.
const STYLES: ReadonlyArray<{ readonly className: string }> = [
    { className: 'notepadia-mark-0' },
    { className: 'notepadia-mark-1' },
    { className: 'notepadia-mark-2' },
    { className: 'notepadia-mark-3' },
    { className: 'notepadia-mark-4' }
];

/** Number of distinct Mark styles exposed by the Find dialog's Mark tab. */
export const MARK_STYLE_COUNT = STYLES.length;

interface FindStateLike {
    searchString?: string;
    matchCase?: boolean;
    isRegex?: boolean;
}

/** Persistence mirror only: findState owns the live search mode. */
const MODE_KEY = 'notepadia.search.mode';

@injectable()
export class NotepadiaSearchMarkContribution implements CommandContribution, FrontendApplicationContribution {

    // style slot -> decorations for the current model
    protected readonly marks = new Map<string /* uri */, Array<{ generation: number; decorations: monaco.editor.IModelDeltaDecoration[] }>>();
    protected readonly collections = new Map<string, {
        control: monaco.editor.ICodeEditor;
        collection: monaco.editor.IEditorDecorationsCollection;
    }>();
    protected generation = 0;
    protected readonly toDispose = new DisposableCollection();

    /** The persisted mode is restored once at startup, then mirrored on change. */
    protected modeRestored = false;

    constructor(
        @inject(EditorManager) protected readonly editorManager: EditorManager,
        @inject(NotepadiaFindState) protected readonly findState: NotepadiaFindState,
        @inject(ApplicationShell) protected readonly shell: ApplicationShell
    ) { }

    onStart(_app: FrontendApplication): void {
        // The .notepadia-mark-N rules were moved out of a document.head
        // <style> injection into style/notepadia-marks.css (imported by the
        // frontend module through style/index.css).
        this.toDispose.push(this.editorManager.onCurrentEditorChanged(() => this.applyToCurrent()));
        this.toDispose.push(this.editorManager.onCreated(() => this.applyToCurrent()));
        this.toDispose.push(this.shell.onDidRemoveWidget(widget => {
            const editor = MonacoEditor.get(widget as EditorWidget);
            const control = editor?.getControl();
            const model = control?.getModel();
            if (!control || !model) {
                return;
            }
            const uri = model.uri.toString();
            const entry = this.collections.get(uri);
            if (entry?.control === control) {
                // Logical mark ranges remain keyed by URI and can be reapplied
                // if the document is reopened, but the closed editor control
                // and its decoration collection must not be retained.
                entry.collection.clear();
                this.collections.delete(uri);
            }
        }));
    }

    onStop(): void {
        this.toDispose.dispose();
        for (const entry of this.collections.values()) {
            entry.collection.clear();
        }
        this.collections.clear();
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(NotepadiaSearchMarkCommands.MARK, { execute: () => this.mark() });
        commands.registerCommand(NotepadiaSearchMarkCommands.MARK_ALL, { execute: () => this.mark() });
        commands.registerCommand(NotepadiaSearchMarkCommands.CLEAR, { execute: () => this.clear() });
        commands.registerCommand(NotepadiaSearchMarkCommands.SELECT_FIND_NEXT, {
            isEnabled: () => this.currentEditor() !== undefined,
            execute: () => this.selectFindNext()
        });
        commands.registerCommand(NotepadiaSearchMarkCommands.EXTENDED_MODE, {
            isToggled: () => this.searchMode() === 'extended',
            execute: () => this.setSearchMode(this.searchMode() === 'extended' ? 'normal' : 'extended')
        });
        commands.registerCommand(NotepadiaSearchMarkCommands.MODE_NORMAL, {
            isToggled: () => this.searchMode() === 'normal',
            execute: () => this.setSearchMode('normal')
        });
        commands.registerCommand(NotepadiaSearchMarkCommands.MODE_EXTENDED, {
            isToggled: () => this.searchMode() === 'extended',
            execute: () => this.setSearchMode('extended')
        });
        commands.registerCommand(NotepadiaSearchMarkCommands.MODE_REGEX, {
            isToggled: () => this.searchMode() === 'regex',
            execute: () => this.setSearchMode('regex')
        });
    }

    protected currentEditor(): MonacoEditor | undefined {
        const widget = this.editorManager.currentEditor;
        return widget ? MonacoEditor.get(widget) : undefined;
    }

    public mark(): void {
        this.markAll();
    }

    /**
     * Color every occurrence of the current search term. Mirrors the Mark tab
     * of the Notepad++ Find dialog: an explicit `style` slot can be chosen
     * (the menu path omits it and keeps rotating through the palette), and
     * `purge` wipes any earlier marks on the document first.
     */
    public markAll(options: { style?: number; purge?: boolean } = {}): void {
        const editor = this.currentEditor();
        const control = editor?.getControl();
        const model = control?.getModel();
        if (!editor || !control || !model) {
            return;
        }
        const rawTerm = this.searchTerm(control);
        if (!rawTerm) {
            return;
        }
        const resolved = this.resolve(control, rawTerm);
        const { matchCase, wholeWord } = this.searchFlags(control);
        const matches = model.findMatches(
            resolved.term,
            true,
            resolved.isRegex,
            matchCase,
            wholeWord ? control.getOption(monaco.editor.EditorOption.wordSeparators) : null,
            false,
            10000
        );
        if (matches.length === 0) {
            return;
        }
        const uri = model.uri.toString();
        if (options.purge) {
            this.marks.delete(uri);
        }
        const slotIndex = options.style !== undefined
            ? ((options.style % STYLES.length) + STYLES.length) % STYLES.length
            : this.generation;
        const slot = STYLES[slotIndex];
        const decorations: monaco.editor.IModelDeltaDecoration[] = matches.map(match => ({
            range: match.range,
            options: { inlineClassName: slot.className }
        }));
        const entries = this.marks.get(uri) || [];
        const without = entries.filter(entry => entry.generation !== slotIndex);
        without.push({ generation: slotIndex, decorations });
        this.marks.set(uri, without);
        if (options.style === undefined) {
            this.generation = (this.generation + 1) % STYLES.length;
        }
        this.applyTo(uri);
    }

    public clear(): void {
        const uri = this.currentUri();
        if (!uri) {
            return;
        }
        this.marks.delete(uri);
        this.applyTo(uri);
    }

    /** Returns whether a match was selected, so callers can report failure. */
    public selectFindNext(): boolean {
        const editor = this.currentEditor();
        const control = editor?.getControl();
        const model = control?.getModel();
        if (!control || !model) {
            return false;
        }
        const rawTerm = this.searchTerm(control);
        if (!rawTerm) {
            return false;
        }
        const resolved = this.resolve(control, rawTerm);
        const { matchCase, wholeWord } = this.searchFlags(control);
        const selections = control.getSelections() || [];
        const last = selections[selections.length - 1];
        const from = last ? last.getEndPosition() : { lineNumber: 1, column: 1 };
        const match = model.findNextMatch(
            resolved.term,
            from,
            resolved.isRegex,
            matchCase,
            wholeWord ? control.getOption(monaco.editor.EditorOption.wordSeparators) : null,
            false
        );
        if (!match) {
            return false;
        }
        const range = match.range;
        const selection = new monaco.Selection(
            range.startLineNumber, range.startColumn, range.endLineNumber, range.endColumn
        );
        const base = last && last.isEmpty() ? selections.slice(0, -1) : selections;
        control.setSelections([...base, selection]);
        control.revealRangeInCenter(range);
        return true;
    }

    /**
     * Search flags coming from the Find dialog (B2). The dialog is the single
     * find UI now, so Match case and Match whole word requested there also
     * apply to the Mark commands; when no term was ever typed (menu Mark on a
     * selection) the editor's own find-widget state is honoured instead.
     */
    protected searchFlags(control: monaco.editor.ICodeEditor): { matchCase: boolean; wholeWord: boolean } {
        const state = this.findState.get();
        const controller = this.controllerState(control) as (FindStateLike & { wholeWord?: boolean }) | undefined;
        const fromDialog = state.term !== '';
        return {
            matchCase: fromDialog ? state.caseSensitive : !!controller?.matchCase,
            wholeWord: fromDialog ? state.wholeWord : !!controller?.wholeWord
        };
    }

    /** Shared resolver so the Mark engine and the dialog agree on the term. */
    protected resolve(control: monaco.editor.ICodeEditor, rawTerm: string): { term: string; isRegex: boolean } {
        return resolveSearch(rawTerm, this.searchMode());
    }

    protected searchTerm(control: monaco.editor.ICodeEditor): string | undefined {
        // Notepad++ semantics: Mark / Select and Find Next operate on the term
        // in the Find box. Only fall back to the current selection when the
        // Find box is empty (the selection is what the Find widget seeds the
        // box with). Preferring the selection over the Find box caused stale
        // selections (e.g. the caret left behind by a previous interaction) to
        // silently override what the user typed.
        const fromDialog = this.findState.get().term;
        if (fromDialog) {
            return fromDialog;
        }
        const fromFind = this.controllerState(control)?.searchString;
        if (fromFind) {
            return fromFind;
        }
        const selection = control.getSelection();
        if (selection && !selection.isEmpty()) {
            return control.getModel()?.getValueInRange(new monaco.Range(
                selection.startLineNumber, selection.startColumn,
                selection.endLineNumber, selection.endColumn
            ));
        }
        return undefined;
    }

    protected controllerState(control: monaco.editor.ICodeEditor): FindStateLike | undefined {
        try {
            const findController = (control as unknown as {
                getContribution?(id: string): unknown | null;
            }).getContribution?.('editor.contrib.findController');
            const state = findController as { getState?(): FindStateLike } | null | undefined;
            return state?.getState?.();
        } catch {
            return undefined;
        }
    }

    /**
     * The shared find state is the single source of truth: the dialog radios,
     * F3 and the Mark commands all read the same mode. localStorage is only a
     * startup mirror, restored once before the first read so the mode survives
     * a reload even when no dialog has been constructed yet.
     */
    public searchMode(): SearchMode {
        this.restorePersistedMode();
        return this.findState.get().mode;
    }

    public setSearchMode(mode: SearchMode): void {
        this.restorePersistedMode();
        this.findState.set({ mode });
        window.localStorage.setItem(MODE_KEY, mode);
    }

    protected restorePersistedMode(): void {
        if (this.modeRestored) {
            return;
        }
        this.modeRestored = true;
        const stored = window.localStorage.getItem(MODE_KEY);
        let mode: SearchMode | undefined;
        if (stored === 'extended' || stored === '1') {
            mode = 'extended';
        } else if (stored === 'regex') {
            mode = 'regex';
        }
        if (mode && mode !== this.findState.get().mode) {
            this.findState.set({ mode });
        }
    }

    protected currentUri(): string | undefined {
        return this.currentEditor()?.getControl().getModel()?.uri.toString();
    }

    protected applyToCurrent(): void {
        const uri = this.currentUri();
        if (uri) {
            this.applyTo(uri);
        }
    }

    protected applyTo(uri: string): void {
        const editor = this.currentEditor();
        const control = editor?.getControl();
        const model = control?.getModel();
        if (!control || !model || model.uri.toString() !== uri) {
            return;
        }
        let entry = this.collections.get(uri);
        if (!entry || entry.control !== control || entry.control.getModel() !== model) {
            entry = { control, collection: control.createDecorationsCollection([]) };
            this.collections.set(uri, entry);
        }
        const all: monaco.editor.IModelDeltaDecoration[] = [];
        for (const stored of this.marks.get(uri) || []) {
            all.push(...stored.decorations);
        }
        entry.collection.set(all);
    }
}