# Changelog

## Unreleased

- **Windows and macOS now run the extension lint and unit-test suites on every push and pull request.** A dedicated CI matrix provides native-platform coverage without duplicating the longer Linux browser E2E jobs.

- **Electron Run process-launch behavior now has automated main-process boundary tests.** The tests cover spawn arguments, working-directory handling, output collection and limits, exit codes, synchronous and asynchronous launch failures, and competing terminal events.

- **Local-files lifecycle hooks are now registered with the frontend application.** The contribution's start/stop cleanup handlers run reliably, so editor-tab handle cleanup and listener disposal are not skipped.

- **Document List listener wiring is now idempotent across widget reattachment.** The widget installs its shared-document and active-document subscriptions once per instance, preventing duplicate updates if the same widget is detached and attached again.
- **The hidden file picker now settles when the native dialog returns focus without `change` or `cancel`.** A deferred focus fallback resolves dismissal after the browser event queue has delivered any real selection event, and the input/listeners are cleaned up exactly once. The local-files E2E suite simulates the focus-only platform behavior.
- **Out-of-order crash-backup captures can no longer commit stale snapshots.** Each document has a latest-capture token checked after asynchronous reads and before IndexedDB writes/deletes; a newer edit or save invalidates older work, and shutdown invalidates outstanding captures.
- **Local File System Access handles are released when their editor tabs close.** The local-files contribution now removes the URI-to-handle entry on shell widget removal and clears remaining references at shutdown, avoiding retention of closed file handles for the entire session.
- **Incremental Search focus retries are cancelled when the bar closes or detaches.** A retry generation prevents delayed callbacks from an earlier search session from focusing a later widget instance; the E2E suite forces delayed focus and closes while retries are pending.
- **Crash-backup editor subscriptions are now scoped to each widget.** Closing a tab disposes its content/dirty listeners immediately, and shutdown disposes any remaining per-widget collections; repeated attachment no longer accumulates subscriptions for the same editor.
- **File-tree drop handling now runs before the window-level upload fallback.** The global file-drop listener moved from capture to bubble phase, allowing target components to call `preventDefault()` and stop propagation before the fallback considers the drop. The local-files E2E suite checks this event ordering.
- **Search Mark no longer retains closed editor controls.** When an editor widget is removed, its matching decoration collection is cleared and removed from the URI map while lightweight mark ranges remain available for a later reopen. Contribution listeners and remaining collections are also disposed at shutdown.
- **Electron now truly falls back when a supplied file path cannot be inspected.** A `stat()` failure clears the resolved path before window selection, preventing the invalid file path from being reused as a workspace root; second-instance launches also open the default window in this case.
- **A late IndexedDB success after a blocked backup-store open now closes its connection.** The open request tracks promise settlement; if another window later releases the version lock, the otherwise-unreachable database connection is closed instead of blocking future upgrades.
- **Crash-backup watching now responds when the preference is enabled mid-session.** Editor listeners are installed independently of the initial setting, while capture/debounce and close cleanup remain gated by the current preference; users no longer need to restart after turning backups on.
- **Supplementary Unicode characters remain intact in text-editing operations.** Overtype replaces the full UTF-16 width of the character under the caret, repeated Column Editor mode cycles complete Unicode code points, and Split Lines never wraps between surrogate halves. Unit and editor E2E coverage exercise emoji cases.
- **Transient workspace filesystem errors no longer erase recent roots.** Only `ENOENT` and `ENOTDIR` prune a saved root; access and I/O failures preserve it in the MRU while skipping it for the current startup selection. Unit tests cover definitive versus ambiguous stat errors.
- **Session restore opens the selected active document only once.** The active file is ordered last so it receives focus without a second open attempt; failures opening any session file, including the active one, stay inside the per-file warning handler.
- **Rejected process-launch requests now report through the Run command UI.** IPC or Run-service promise failures are caught at the execution boundary and shown as a command-specific error instead of escaping the dialog/menu's fire-and-forget handlers as unhandled rejections.
- **Workspace-root containment now accepts files beneath the filesystem root.** Upload conflict validation no longer constructs a `//` descendant prefix when the workspace is `/`; unit tests cover root-level and nested descendants.
- **Stale Search Results hits now fail visibly instead of leaking rejected promises.** If a file is deleted or becomes unavailable after a search, opening its hit reports a file-specific error and leaves the stored results intact. The Search Results E2E suite now deletes a searched file before activating its hit.
- **Find and Replace text fields now restore their post-edit selection after ReactWidget updates.** The shared-state subscription remains the single render trigger, and the input selection/caret is reapplied after the controlled render so interior edits do not jump to the end.
- **Find input edits no longer schedule duplicate dialog renders.** The shared find-state subscription is now the single render trigger for option changes, avoiding a second ReactWidget update on every keystroke. The Find dialog E2E suite checks that Backspace at an interior caret position preserves the resulting caret position.
- **Handle-backed local saves no longer mark newer edits as saved.** After a successful write, Notepadia clears the tab's dirty state only when the live editor buffer still matches the exact text snapshot written to disk. A deferred-write E2E regression edits the document while Ctrl+S is pending and verifies the later edit remains dirty.
- **File Rename now keeps the editor that initiated the command.** If another tab becomes active while the Rename dialog is open, the move still carries the initiating tab's latest buffer rather than copying text from the newly active tab. The File menu E2E suite covers this interleaving.

- **A full bug-scan remediation pass covers 31 audited issues across the
  editor.** It spans find/replace correctness (named captures, multiline
  regexes, selection scope, file replacement and status feedback), save and
  state safety (dirty buffers, uploads, renames, recovery and local saves),
  utility correctness (date/time formats, regex escaping, multiline selection
  and whitespace operations), and documentation and tests (tokenizer guards,
  unit coverage and the end-to-end suite inventory).
- **Regex Find & Replace now expands backreferences in the Replace field.**
  `\1` / `$1`, `\2` / `$2`, `${n}`, `$0` / `$&` and named groups all insert the
  captured text in `Replace`, `Replace All`, `Replace All in All Opened
  Documents` and `Find in Files ▸ Replace All`; previously they were written
  into the document literally. Replacement now follows the selected Search
  Mode: Extended mode decodes `\n`, `\t`, `\xHH` and the rest of the escape
  table, Normal mode stays literal, and Regex mode also accepts `\\`, `$$` and
  control escapes. The Find in Files tab now uses the same per-match resolver
  instead of Theia's literal replace (whose preview disagreed with its result),
  publishes its hits to the Search Results window, and honours Extended-mode
  escapes when searching too. Search mode now has one source of truth
  (`NotepadiaFindState`) shared by the dialog, the Mark engine and F3.
  `Replace All in All Opened Documents` now reaches background tabs whose
  Monaco model is detached while hidden and counts only documents it changed;
  Find in Files rejects structurally invalid regular expressions instead of
  showing `No results` when the backend swallows ripgrep's parse error.
  `test/replace-pattern.test.cjs`, `e2e/find-dialog.cjs` and the new
  `e2e/find-replace-files.cjs` cover the behaviour, with `docs/usage.md` and the
  README updated.
- **Syntax highlighting now follows Alabaster's role model in every theme.**
  Comments are red, strings green, numbers and constants mauve,
  function/type definitions and tags blue, and punctuation grey, with
  keywords and ordinary identifiers left as text. Classic uses Catppuccin
  Latte, Classic Dark uses Mocha, and High Contrast uses Mocha's hues on black.
  JSON keys and values, HTML/XML tags and attributes, CSS selectors and
  properties, Markdown headings/links/code, YAML keys and scalars, and
  PowerShell variables and constants each get dedicated Monarch rules.
  `theme-tokens.test.cjs` guards the palette mapping and
  `language-tokens.test.cjs` guards the generated tokenizers.
- **A document can no longer become the workspace root.** Theia remembers the
  last path it was asked to open, and a plain file passed by the desktop app or
  a stale recent-workspace entry was restored as the workspace on the next
  launch — showing "enclosure.scad (Workspace)" and reopening a file that had
  already been closed. The backend now keeps only directories and real
  `.theia-workspace` / `.code-workspace` files in the recent list and skips
  anything else when choosing the startup root. `workspace-root.test.cjs`
  covers the classification, and `e2e/show-symbol.cjs` now also guards the
  whitespace-marker colour against the light theme.
- **Markdown single quotes no longer trigger string highlighting.** In the
  curated language configuration for Markdown, apostrophes (common in US
  English contractions like "don't" or "it's") are no longer treated as string
  delimiters or auto-closed, so they don't grey out the rest of the text.

## 2026.10.18 (Startup update offer and quality pass)

- **Check for Updates always shows your version and the result, and an
  available update now offers itself on launch.** `Help ▸ Check for Updates...`
  opens its dialog seeded with the installed version, so even the first
  "Checking for updates..." frame names what you have, and the startup check —
  which used to discard its answer unless the dialog happened to be open — now
  opens the same dialog when a newer GitHub release exists while staying quiet
  when you are already up to date or the check fails (policy in
  `extensions/notepadia/src/common/updater-policy.ts`, covered by
  `test/updater-policy.test.cjs`). The duplicate electron-main startup timer is
  gone, so a launch checks GitHub Releases once instead of twice, and the
  backend pushes its current status to a newly connected frontend so the
  version is known from the start. `docs/usage.md`, `docs/releases.md`,
  `docs/architecture.md` and the README follow.
- **Accessibility coverage now spans every dialog and panel added since the F1
  pass; three defects it found are fixed.** `e2e/a11y.cjs` runs axe on the
  Search Results window, Incremental Search, the Function List, and the Run,
  Column Editor, Summary, Windows and customized Date & Time dialogs, and
  asserts every interactive control in each has an accessible name, read through
  Chromium's accessibility tree. That found and fixed: the Column Editor's field
  labels were not associated with their controls (focusing them announced an
  unnamed edit), the customized Date & Time box's format label had the same gap,
  the Windows dialog marked its column header `role="row"` outside any grid
  (a critical ARIA violation; it is now a presentational legend and each row
  names its Name, Path and Type), and the Incremental Search bar's labels used a
  hint colour that failed the contrast check and now use the primary foreground.
  Each fix has a guard in the suite.
- **A repeatable screen-reader test plan, and CI builds to run it against.**
  `docs/screen-reader-test-plan.md` scripts the manual verification a tree read
  cannot do, for Orca on Linux against the browser build and NVDA on Windows
  against the packaged build, with a checklist and a version record a second
  person can fill in. A new *Test Builds (screen-reader evaluation)* GitHub
  Action (`workflow_dispatch`) builds unsigned Windows and macOS artifacts and
  uploads them, so the Windows run no longer waits on a local machine.
- **Local-file dialogs open where you expect.** `Open from Computer`,
  `Save To This Computer...` and the upload conflict's `Save As` now start the
  runtime's picker in the user's home folder in the desktop app, instead of
  wherever the server workspace happened to be. A browser cannot address `$HOME`
  through the File System Access API, so the browser picker reopens at the folder
  used last in this profile (a remembered handle kept in IndexedDB) and otherwise
  falls back to the browser default. Both the home-folder and the
  remembered-directory paths are asserted in `e2e/local-files.cjs`.
- **`Find in Files...` from a folder now searches that folder.** Opening it from
  the Folder as Workspace context menu seeds the picked folder (relative to the
  workspace root) into the dialog's Directory field, a real hand-off rather than
  a cosmetic default; `e2e/find-dialog.cjs` asserts the seeded path and the
  Find in Files tab. The Electron smoke test now also proves the native
  `F5` / `Ctrl+F5` Date & Time chords are delivered in the packaged app, where
  the browser never sees them, and the not-offered C3 limits (Show Wrap Symbol,
  folding past level 7) are stated in `docs/differences.md`.
- **A supported shared-instance answer, and a self-updating unsigned-macOS
  warning.** `docs/deployment.md` now names one-container-per-user as the
  supported shared-instance shape and shows the compose that gives each user
  their own workspace **and** their own `THEIA_CONFIG_DIR` volume (validated
  with `docker compose config`), instead of only warning that the shipped
  single container is a shared whiteboard. The release notes now prepend what
  Gatekeeper does to the unsigned macOS build and how to get past it, a warning
  that disappears on its own once `CSC_LINK` is configured.
- **The updater's release gate is now satisfied, and its status is recorded.**
  `2026.10.10` is published (so an installed `2026.10.9` is offered it — the
  updater ignores drafts), the three update manifests are confirmed to download
  from it with a consistent `version`/`files`/`sha512`, and the published
  release's notes now tell macOS users what Gatekeeper will do to the unsigned
  build and how to get past it. The one remaining step — an installed build on
  Windows and Linux actually updating itself — is written up in
  `docs/releases.md` and left open in `docs/roadmap.md`.

## 2026.10.10 (Electron parity pass and first tagged release)

- **Electron gets native routes for the browser-first work (G5); the first
  release is cut from a git tag.** A `vYYYY.M.D` tag is pushed for the first
  time, so `release.yml` runs from a tag (previous releases were manual
  dispatches): it computes the version from the tag, builds Windows, Linux and
  macOS in parallel, and publishes `v2026.10.10` with the installers, the
  update manifests (`latest.yml`, `latest-linux.yml`, `latest-mac.yml`) and a
  `.sha256` checksum per artifact. The macOS build remains unsigned until
  Apple signing secrets are configured.
- **Local files now use the native OS dialogs in Electron.** The File System
  Access API only exists in the browser, and the navigator also replaces the
  web dialogs with native ones, so Open from Computer, Save To This
  Computer... and the Upload to Workspace... pick all branch on the runtime:
  the native dialogs hand back real `file://` URIs that the app's own backend
  reads and writes directly (no remembered handles, and Ctrl+S writes back to
  the picked file).
- **Print and Print Preview... print in place in Electron.** `window.open` is
  intercepted by the core `setWindowOpenHandler`, so the separate-print-window
  route was unusable; the page now prints itself through `window.print()` with
  a scoped stylesheet that is cleaned up after the dialog.
- **The packaged Electron app no longer shows the workspace-trust dialog at
  startup.** The committed Electron `src-gen` had gone stale and dropped the
  whole `preferences` block, so the app never applied
  `security.workspace.trust.enabled: false`. Regenerating it embeds all 34
  defaults, and `scripts/check-preference-defaults.mjs` (`yarn check:prefs`)
  now also verifies the committed `src-gen` configs carry them, so the
  regression cannot recur unnoticed.
- **The release workflow smoke-tests the packaged app before publishing.** A
  new `scripts/electron-smoke.mjs` launches the built binary on a real
  workspace over the Chrome DevTools Protocol and asserts the window and
  Notepadia toolbar render, no workspace-trust dialog and no Restricted Mode
  appear, and that native Ctrl+N opens a new document. It runs on every
  platform leg via `xvfb-run` on the headless Linux runner.
- **The updater now has a working logger in Electron.** The Electron main
  container never bound a logger, so `NotepadiaUpdater` could not log; the
  container now provides the console-backed logger stack.

## 2026.10.09 (Release pipeline verified end to end)

- **The release workflow has actually run, including the macOS leg that had
  never been exercised.** A `workflow_dispatch` run built and published all
  three platforms. The in-CI macOS verification passed: the Info.plist was
  `plutil -lint` clean, all 22 configured file-association extensions were
  emitted as `CFBundleDocumentTypes`, the DMG passed `hdiutil imageinfo`, and
  the unsigned build skipped `codesign`/`spctl` rather than failing
  (`Verification: Info.plist valid, unsigned build OK`). The published release
  carries the macOS DMG/zip and `latest-mac.yml`, the Windows installers and
  `latest.yml`, and the Linux AppImage/deb/rpm and `latest-linux.yml`, each
  artifact with a `.sha256` checksum. Run:
  https://github.com/mrhunsaker/notepadia-theia/actions/runs/38005560205
- **`workflow_dispatch` releases no longer pick up the branch name as their
  version.** The version step treated `GITHUB_REF_NAME` as a tag even for a
  branch dispatch, so a run from `main` produced version `main` and failed
  every leg. It now strips `v` only when `GITHUB_REF_TYPE` is `tag`, and
  otherwise falls back to the current UTC date (`YYYY.M.D`).
- **Unsigned macOS builds no longer crash in electron-builder.** The signing
  environment set `CSC_LINK` to an empty string when no Apple certificate was
  configured; electron-builder reads that as a path and rejected the project
  directory (`<projectDir> not a file`). The workflow now exports the Apple
  Developer ID secrets only when they exist and sets
  `CSC_IDENTITY_AUTO_DISCOVERY=false` otherwise, so unsigned builds proceed
  cleanly.

## 2026.10.08 (Screenshot baselines and CI sharding)

- **A styling regression now fails CI with a visible diff.** A 41st e2e suite
  (`e2e/screenshots.cjs`) renders the running app at a fixed 1280x800 viewport
  and pixel-diffs the main editor and the Find dialog against the committed
  baselines in `e2e/baselines/` (`pixelmatch` + `pngjs`, with a small
  anti-aliasing tolerance). On drift the failure artifact bundle carries the
  `baseline-*`, `actual-*` and `diff-*` PNGs; refresh the baselines deliberately
  with `E2E_UPDATE_BASELINES=1`.
- **Shared e2e helpers.** `clickToolbarButton`, `openFindDialog`, `statusField`
  and `panelIsVisible` live in `e2e/lib.js` instead of being re-spelled in every
  suite.
- **The e2e workflow is sharded** across two interleaved matrix jobs
  (`E2E_SHARD=1/2` and `2/2`) so the wall-clock stays under 20 minutes; each job
  still runs lint, build and the unit tests.

## 2026.10.08 (Documentation truth pass)

- **The documentation now describes what the app does, not what it was meant
  to do.** `docs/usage.md` is rewritten around the Notepad++ menu tree - every
  menu and submenu in order, each entry with its chord and whether a browser
  limits it - and a new `docs/differences.md` page [Differences from
  Notepad++](https://mrhunsaker.github.io/notepadia-theia/differences/) records
  each deliberate deviation and why. The README's "What is implemented" list
  was checked claim-by-claim against the code and corrected where it had
  drifted: the Language menu is 21 curated languages (not 22), the toolbar is
  27 buttons, the e2e suite count is 40, Function List is implemented (not
  "deliberately absent"), `EOL Conversion` offers LF and CRLF (not CR), and
  the docs now describe the ISO-8859 family reachable through `Change File
  Encoding...`. The four product screenshots join the docs home page.
- **`Ctrl+F5` inserts the long Date & Time again.** The chord had been bound to
  the *short* format since the browser-chord table was added, so `Ctrl+F5`
  inserted the same `HH:mm:ss dd/MM/yyyy` as `F5`. It now inserts
  `ddd, MMM d, yyyy h:mm tt`, matching Notepad++ and the documentation;
  `Ctrl+Alt+Shift+D` remains the browser-safe alternate.

## 2026.10.07 (Incremental Search)

- **Notepad++'s Incremental Search bar - live, from the caret.** `Ctrl+Alt+I`
  (or `Search ▸ Incremental Search`) opens a thin bar docked at the foot of
  the editor. Unlike the Find dialog it does not wait for a button: every
  keystroke searches the whole term and jumps to the next occurrence after the
  caret, wrapping around the end of the document. `Enter` / `Shift+Enter` (and
  the **▲**/**▼** buttons) step one occurrence at a time, and a **Highlight
  all** checkbox colours every occurrence before cleaning up when the bar
  closes.
- **No match is red, and it is spoken.** A search that finds nothing turns the
  field background red - Notepad++'s signature feedback - and a `role="status"`
  live region announces `no match`, so a screen reader hears what the colour
  shows.
- **The bar and the Find dialog agree.** The term, **Match case** and the
  Search Mode radios (Normal / Extended / Regular expression) come from the
  same shared sources the Find dialog uses, so toggling Match case in either UI
  changes it in both and the bar's searches honour the mode.
- **Escape returns the caret - unless you accepted a jump.** The bar remembers
  the caret it opened on and puts it back on Escape while no match has been
  accepted; once a match has been stepped to with Enter, Escape keeps the jump.
  Escape works from any control inside the bar, not just the text field.
- Two details a first draft got wrong are worth naming. `ReactWidget` does not
  paint until it receives an update request after attach, and the bottom dock's
  activation is asynchronous and slow, so the widget forces an early render
  and the focus loop keeps requesting focus on the term field until it sticks -
  otherwise the first keystrokes land in the editor. Monaco draws selections as
  empty overlay rectangles, so the `incremental-search` e2e suite reads the
  selected text by geometry, not by scraping the overlay.

## 2026.10.04 (Search Results window (F7))

- **Every search you run is now remembered.** `F7` (or
  `Search ▸ Search Results Window`) opens a panel at the foot of the window
  that lists the hits of the two Find All actions and of Find in Files' Find
  All, newest run last, each under a header such as
  `Search "foo" (12 hits in 3 files of 1 searched)`. A group stays until you
  clear it, and each group's files can be collapsed and expanded.
- **`F4` / `Shift+F4` walk the results, wrapping at either end.** With no row
  chosen, stepping starts from the caret in the editor, so F4 straight after a
  search lands on the hit at or after the caret rather than the top of the
  list.
- **The results are a tree to a screen reader.** Each row announces its level
  and expanded or collapsed state, one roving `aria-activedescendant` carries
  the cursor, and a search that adds hits announces the new count through a
  polite live region.
- A workspace header stops at `in N files`: the search backend reports the
  matches it found but never how many files it looked at, and a guessed
  `of N searched` would be worse than none.

## 2026.10.04 (Keyboard and screen reader verification)

- **The workbench is reachable with Tab alone, and the editor is no longer a
  trap.** Measured against the running app rather than read off the source, Tab
  walks menu bar, toolbar, document tabs, editor and status bar in that order,
  and every stop announces itself through Chromium's accessibility tree. Monaco
  binds Tab to insert a tab - Notepad++ behaviour, kept - so Escape then Tab is
  the way out, which is the same escape hatch VS Code uses.
- **Three upstream shell defects fixed at runtime.** Lumino left document tab
  titles as `<li>` elements inside a `role="tablist"` `<ul>`, which axe calls
  `aria-required-children` (critical) and `listitem` (serious) and which kept
  tabs out of the tab order; Lumino marked submenu items `role="presentation"`,
  leaving `role="menu"` with no valid children; and Theia put `aria-label` on
  roleless status bar `<div>`s, one of them literally
  `$(bracket), [object HTMLDivElement]`. All three are repaired by attribute
  writes only, and can go when the shell stops producing them.
- **Four Notepad++ Classic colours adjusted to meet WCAG AA**, each the nearest
  passing value: inactive line numbers `#808080` to `#767676`, shown whitespace
  `#A0A0A0` to `#8A8A8A` (and `#5A5A5A` to `#6A6A6A` in the dark palette), and
  the button background `#0078D7` to `#0072C6`. Disabled toolbar icons dim at
  `0.5` rather than `0.4` because the icon is the button's only content and
  0.4 falls to 2.8:1. Every shipped palette is now checked in
  `theme-contrast.test.cjs`, and the Find dialog's labels moved off the hint
  colour that was failing 4.5:1.
- **A high-contrast theme ships alongside the two Classic palettes**, with pure
  black surfaces and editor text at AAA. *Settings > Preferences > Color Theme*
  lists all three.
- **What is still missing is written down.** Monaco's Alt+F1 accessibility help
  is not registered by Theia 1.75 and does nothing, and no NVDA or Orca session
  has been recorded yet. `docs/accessibility.md` says so plainly rather than
  claiming full support, and `e2e/a11y.cjs` asserts the Alt+F1 gap so it stays
  visible. Real screen reader verification is the one item still owed.

## 2026.10.03 (The Run menu)

- **Notepad++'s `Run...` is here, in a form a browser tab can actually
  honour.** A new top-level `Run` menu sits where Notepad++ has it, between
  `Macros` and `Window`. A command that resolves to an `http://` or `https://`
  URL opens in a new tab; anything else says plainly that starting a program
  needs the desktop build. Nothing fails silently, and the menu is not
  registered at all when it would have nothing to offer.
- **Notepad++'s `$(NAME)` run variables expand, in a pure, unit-tested
  function.** `$(FULL_CURRENT_PATH)`, `$(CURRENT_DIRECTORY)`, `$(FILE_NAME)`,
  `$(NAME_PART)`, `$(EXT_PART)`, `$(CURRENT_WORD)`, `$(CURRENT_LINE)`,
  `$(CURRENT_LINESTR)` and `$(CURRENT_COLUMN)` are replaced before the command
  is handed anywhere. Both `/` and `\` are understood, only the last extension
  is split off (`.gitignore` is all name, `archive.tar.gz` keeps `archive.tar`),
  and an unknown variable such as `$(HOME)` is passed through untouched -
  dropping it would run a different command than the one you typed.
- **Named commands are saved and listed in the menu.**
  `Run ▸ Modify Shortcut/Delete Command...` keeps up to ten named entries in
  the Run menu, runs one or deletes one, and persists them across restarts
  through Theia's `StorageService`. The dialog keeps Notepad++'s label but does
  not store a shortcut per entry; keybindings live in the keybindings
  preferences instead, so nothing is faked.
- **The desktop build really can launch, behind a switch that is off by
  default.** In the packaged app the expanded command goes to
  `child_process.spawn` over a dedicated Electron channel, in the current
  document's directory, reporting back the exit code and up to 64 KiB of
  output. That is a genuine security surface - a saved command is arbitrary
  text - so it requires the `notepadia.run.allowProcessLaunch` preference,
  which is off until you turn it on.
- **Enter runs a command once.** The dialog overlay already routes Enter to the
  open dialog, so the command box has no handler of its own; without that
  detail a single Enter would have run the command twice.

## 2026.10.03 (The Window menu)

- **Notepad++'s Window menu is here.** A new top-level `Window` submenu sits
  where Notepad++ has it, between `Macros` and `Settings`. It lists the first
  ten open documents numbered from one; clicking an entry activates that tab,
  and the list is renumbered as tabs open and close.
- **`Windows...` opens Notepad++'s document switcher.** The dialog lists every
  open document with `Name`, `Path` and `Type` columns and offers `Activate`,
  `Save`, `Close` and `Sort`. Rows are multi-selectable (Ctrl/Shift click, or
  Space with the keyboard), so several documents can be saved or closed at once;
  `Sort` cycles Name, Path and Type and reverses on wrap.
- **The Window menu and the Document List now share one model.** A new
  `NotepadiaOpenDocuments` service lists the main-area editors in tab order and
  exposes "the set changed" and "the active document changed" as separate
  events, so both surfaces cannot disagree about what is open.
- **The menu rebuild no longer tears itself down.** Opening a top-level menu
  moves focus, and the first cut rebuilt the Window list on every active
  change - which cleared and refilled the menu bar while the menu was opening,
  leaving every menu showing nothing. The menu now listens only for documents
  being added or removed and rebuilds on the next tick, so it never touches the
  bar from inside the shell's widget event.

## 2026.10.03 (The View menu is complete)

- **The View menu now has the entries Notepad++ keeps there.** A **Show Symbol**
  submenu (Show Space and TAB, Show All Characters, Show End of Line, Show
  Indent Guide), **Fold All** (`Alt+0`) and **Unfold All** (`Alt+Shift+0`), a
  **Fold Level** submenu (`Alt+1`-`Alt+7`, `Alt+Shift+1`-`Alt+Shift+7`),
  **Clone to Other View** and **Move to Other View**, **Synchronize Vertical
  Scrolling** and **Synchronize Horizontal Scrolling**, **Summary...**, **Full
  Screen** (`F11`) and **Post-It** (`F12`). The old single "Show All
  Characters" row is now inside Show Symbol, where Notepad++ has it, and is no
  longer duplicated at the top level.
- **Show Symbol writes Monaco preferences, not just today's widget.** The
  toggles used to call `control.updateOptions()` on the current editor, which
  Theia overwrote on its next preference pass because the product pins
  `editor.renderWhitespace: "none"` - so checking Show Space and TAB lit the
  check mark and drew nothing. The commands now write `editor.renderWhitespace`,
  `editor.guides.indentation`, and `editor.experimentalWhitespaceRendering`
  (whitespace glyphs are only drawn as `.mwh` in Monaco's `font` renderer, not
  in its default `svg` overlay). A preference change reaches every open editor
  and survives a reload.
- **Show End of Line is a decoration, because Monaco has no end-of-line glyph.**
  Monaco exposes no option that draws a `¶`, so each line gets a decoration
  whose `afterContentClassName` is turned into a `::after` box by the
  extension's stylesheet. An inline `after` cannot be passed straight through
  `deltaDecorations`; only a registered class survives the view-model's
  decoration pipeline.
- **Folding stops at level 7 because Monaco does.** Notepad++ offers eight
  levels; Monaco registers `editor.foldLevel1` through `editor.foldLevel7` and
  nothing for eight, so the eighth row is left off rather than bound to an
  action that does not exist.
- **Split view is exactly two panes, and it scrolls in sync.** Clone puts the
  current file in a second pane, Move leaves it only in the other pane, and
  closing the pane returns the file. With both open, Synchronize Vertical /
  Horizontal Scrolling mirrors the two positions through a re-entrancy guard, so
  one pane following the other does not bounce back.
- **Full Screen and Post-It are the browser's to build, and they are.** Full
  Screen drives the Fullscreen API on the document; Post-It hides the menu bar,
  toolbar, tab bar and status bar and leaves the editor, and is a real view mode
  rather than a one-off class. `F11` is claimed by the browser before the page
  sees it, so `Ctrl+Shift+F11` ships alongside it, the way the other
  browser-reserved chords already do.
- **Summary... counts with the status bar's own arithmetic.** Characters,
  words, document lines and selected characters come from the same pure
  functions that feed `length : N lines : N` and `Sel`, so the dialog and the
  status bar cannot disagree.
- **Show Wrap Symbol, Function List and Project Panels are not offered.**
  Monaco 1.75 has no wrapping-indicator option to bind Show Wrap Symbol to;
  Project Panels is already `Open Folder as Workspace...`; and Function List
  arrives with the function-list work it depends on, rather than as a row with
  no panel behind it.

## 2026.10.03 (Begin/End Select keeps up with the arrow keys)

- **Arrow keys no longer throw the caret across the selection.** With a
  Begin/End Select anchor live, Monaco collapses a live selection to one of its
  ends on a plain arrow press rather than extending it, so a single ArrowRight
  could carry the caret from column 1 straight to the anchor at column 5 — and
  the selection it had been building with it. Extending now records the caret it
  installed so Monaco's echo of that write is not mistaken for a fresh move, and
  a navigation key is flagged before the editor handles it so the move is
  re-extended from the anchor instead. The result is what Notepad++ does: each
  arrow press moves the caret one step and the selection follows.
- **The anchor is armed until the second press, so the tests say so.** A test
  that armed Begin/End Select and went on to use the caret was still under its
  anchor, and the selection that followed swallowed the word Multi-Select All
  was asked to find. The e2e now disarms it explicitly between the two.

## 2026.10.02 (`Open` means your own computer)

- **`Open` now means one thing everywhere: a file picker on your own disk.**
  The `File` menu entry, the toolbar's Open button and `Ctrl+O` are a single
  command labeled `Open from Computer`, and all three open your machine's file
  picker. Previously the menu entry and the toolbar button ran Theia's
  workspace browser, so a Notepad++ user pressing `Ctrl+O` — which in
  Notepad++ always means "my own disk" — got a directory listing of a server
  they could not see, while the command that actually worked sat one row below
  under a different name.
- **The server workspace kept its route, under a name that says so.**
  `Open from Workspace...` browses the workspace; `Save As...`, `Save` and
  `Save All` still write to it. No control in the application is labeled
  `Open...` any more, so the verb can no longer resolve to two different
  filesystems. `Open Folder as Workspace...` and `Upload to Workspace...` are
  unchanged.
- **The toolbar button's tooltip and accessible name follow.** They derive from
  the button's label, so the Open button now announces "Open from Computer"
  rather than "Open". A unit test pins the button to `notepadia.file.openLocal`
  and the test that catches dead toolbar commands no longer treats
  `core.open` as a sanctioned target, so pointing the button back at the
  workspace browser fails the build.

## 2026.10.01 (The Edit menu is complete)

- **The Edit menu now has the clipboard, insertion, selection and protection
  entries Notepad++ has.** Copy to Clipboard, Paste Special, Insert ▸ Date &
  Time, Set/Clear Read-Only, Begin/End Select, Multi-Select All, Column Mode,
  Clipboard History and the Character Panel entry are all there, in
  Notepad++'s positions, and every one of them acts on the buffer rather than on
  a string the app keeps beside it.
- **Copy to Clipboard answers "where am I", not "what is this".** The text is
  already on the clipboard after any ordinary Copy, so the submenu offers the
  current full file path, the current filename and the current directory path,
  and is disabled on an untitled document that has no path to report. The write
  goes through `navigator.clipboard` with a real `execCommand` fallback,
  because a page served over plain `http` on a LAN is not a secure context and
  there the async API is simply absent.
- **Paste Special judges the clipboard against the line above the caret.** Paste
  and Indent lines the pasted block up with the code around it, Paste and
  Unindent takes the duplicate indent back off, and Paste Unformatted is the
  plain `text/plain` flavour unchanged. Reading the clipboard needs a secure
  context and a permission, so where the browser refuses, the app says so in a
  message rather than silently pasting nothing; `Ctrl+V` never needs either.
- **Date & Time comes in Notepad++'s two defaults and a box that checks its
  input.** `F5` inserts `HH:mm:ss dd/MM/yyyy`, `Ctrl+F5` inserts
  `ddd, MMM d, yyyy h:mm tt`, and the customized dialog takes a token string
  where quoted text is literal. A format with no token in it is refused with a
  reason instead of inserting the same constant string every time. `MM` is
  always the month and `mm` always the minutes, where Windows' `strftime` has
  to guess from the token in front of it and nobody remembers that rule.
- **Read-only is a property of the document, enforced by the editor.**
  `File ▸ Set/Clear Read-Only` (`Ctrl+Alt+R`) sets Monaco's own `readOnly`
  option, so typing, pasting and shortcuts the app does not know about are all
  rejected in the same place; the tab shows the padlock the tab decorator
  already painted and the status bar mode field reads `Read-Only` instead of
  `INS` / `OVR`. The flag is keyed by document path, so it survives a tab
  switch and a close-and-reopen in the same session without leaking onto
  untitled buffers.
- **Begin/End Select and Multi-Select All do what Notepad++'s do.** The first
  `Ctrl+Alt+B` drops an anchor, every later caret move extends the selection
  from it, and the second press leaves the selection on screen and forgets the
  anchor — per document, so switching tabs and back keeps it. Multi-Select All
  puts a cursor on every occurrence of the word under the caret with no
  selection required, with Match case and Whole word variants, and stops at
  1000 cursors *saying* it stopped.
- **Column Mode is a command, not a dialog.** `Alt+C` turns the current
  selection into a rectangular block — the selection's columns applied to every
  line it covers — for the people who do not know Monaco's `Alt` + drag. It sits
  beside the existing Column Editor in Line Operations, and is labelled without
  a `...`, because a menu entry that promises a dialog and opens none is worse
  than one that says what it does.
- **Clipboard History records what actually went to the clipboard.** The list is
  filled from the editor's own `copy` and `cut` events, so it catches `Ctrl+C`
  from anywhere in the app, not only from a Notepadia command; one click puts an
  entry back at every caret as a single undoable edit. It holds the session's
  last 20, is not written to disk, and copies made outside the app's window are
  not observable by a web page at all.
- New pure modules with 70 unit tests over them:
  `src/common/date-time-formats.ts` (the whole token table),
  `src/common/paste-special.ts` (the indent decisions),
  `src/common/column-block.ts`, `src/common/multi-select.ts` and
  `src/common/clipboard-history.ts`.
- The new `edit-extras` e2e suite drives all of it in a real browser: a path,
  a name and a folder read back off the system clipboard; each of the two
  default date formats and a custom one in the model, with a token-free format
  refused; a read-only document that ignores typing and clears again on
  `Ctrl+Alt+R`; a selection that grows from an anchor; four cursors from
  `search.txt`; a four-cell block edited in one keystroke; a copy landing in the
  history and back in the buffer; and all three Paste Special results compared
  against the exact expected text.
- A Theia 1.75 detail that bit the first draft and is worth recording: the
  per-editor cursor listener and the document-level `copy` listener were pushed
  into one `DisposableCollection`, and the editor listener was disposed on
  every tab switch — which silently took the clipboard listener with it. The
  app-lifetime and per-editor disposables are now separate collections.
- `F5` and `Ctrl+F5` are bound as Notepad++ binds them, and the browser claims
  both, so `Ctrl+Alt+D` and `Ctrl+Alt+Shift+D` are added alongside them for the
  web — the same treatment `Ctrl+N` and `Ctrl+O` already had.

## 2026.9.30 (The File menu finishes its job)

- **The four file commands a Notepad++ user reaches for without thinking are
  here.** `Reload from Disk`, `Save a Copy As...`, `Rename...` and `Delete from
  Disk` are in the File menu, and each one goes through Theia's `FileService`,
  so the tab, the file tree and the bytes on disk agree afterwards rather than
  the file being changed behind Theia's back.
- **`Save a Copy As...` copies without moving.** The buffer is written to the
  chosen name and the tab stays on the original file, so the next `Ctrl+S` goes
  where it always did. It works on an untitled document too, which gets a `.txt`
  so the copy is a file the user's own tools can open.
- **`Rename...` keeps the tab on the file.** Renaming moves the file and puts
  the open tab on the new path — a tab left pointing at the old path would
  quietly recreate it on the next save. Unsaved text is carried across, and the
  box refuses `..` and absolute paths: a command named "Rename" should not also
  be a way to move a file out of the folder the user is looking at.
- **`Reload from Disk` asks only when there is something to lose**, and
  `Delete from Disk` always asks, naming the file it is about to remove and
  saying when unsaved changes will go with it. Deleting closes the tab instead
  of leaving a dirty editor open on a file that no longer exists.
- **`Open Folder as Workspace...` is back in the File menu.** Theia's
  `workspace:open` command was being unregistered to keep duplicate folder
  entries out; it is now registered once, under its own label, at the position
  Notepad++ puts it.
- New `src/common/file-operations.ts` holds the decisions as pure functions —
  where a rename should resolve to, the copy's default name, and the wording of
  the two destructive prompts — with 27 unit tests over it.
- Three Theia 1.75 details were wrong in the first draft and are worth naming.
  `Path.name` is the file name *without* its extension, so the rename box opened
  on `notes` for `notes.txt` and an `app.js` copy would have been offered as
  `app.txt`; the right field is `Path.base`. `SingleTextInputDialog`'s validator treats a
  `DialogError` **string as the error message**, so an accepted name returns the
  empty string, not the name. And `tab-replace` cannot be used to re-point an
  editor after a move — by then the old widget is not a usable reference in the
  shell layout and the shell throws "Reference widget is not in the layout" — so
  the new resource is opened and the stale tab dropped instead.
- The `file-menu` e2e suite drives all four against the disk in a real browser:
  the menu shape and order, a copy that leaves the tab and the original file
  alone, a reload that brings the file back without writing to it, a rename that
  moves the file and follows it, a save after the rename landing on the new
  file, and a delete that removes the file and closes the tab.

## 2026.9.29 (Nothing unsaved is lost to a crash)

- **A crash, a killed browser tab, or an accidental close no longer takes your
  text with it.** Measured first, not assumed: Theia already asks before a tab
  with unsaved changes is closed, but the text lived only in memory — reloading
  a dirty `new 1` left no tab and no content at all. A copy of every document
  with unsaved changes is now written to the browser's own IndexedDB a few
  seconds after you stop typing, and the next launch brings those documents
  back, marked dirty so `Ctrl+S` is what keeps them.
- **Saving or discarding clears the copy.** What you deliberately threw away
  does not reappear the next morning, and what you saved does not come back as a
  duplicate.
- **Recovery never overwrites a file that moved on.** A file whose disk mtime is
  newer than the copy is left alone and the copy is dropped; a document with no
  file behind it, like an untitled buffer, is always recoverable, because there
  is no disk version that could supersede it.
- **Bounded by design.** A document over 2 MB is skipped rather than stored, the
  total across all documents is capped at 8 MB with the oldest copy evicted
  first, and a copy of a document that has since grown past the limit is
  dropped rather than left behind stale.
- **Two settings, both documented:** `notepadia.backup.enabled` (on by default)
  and `notepadia.backup.intervalSeconds` (5). Turning the feature off stops new
  copies without deleting the ones already taken.
- **The storage is the page's own.** IndexedDB in the browser rather than
  Theia 1.75's `StorageService`, which is localStorage: a small synchronous
  string store, the wrong shape for document text, and writing a large buffer
  synchronously on the main thread is exactly the jank a backup feature must
  not add. Nothing leaves the browser, and no other user can read it.
- New `src/common/backup.ts` holds the policy as pure functions — record
  validation, UTF-8 size limits, what to do on capture, whether a backup is
  worth restoring, and which copies to evict — with 54 unit tests over it. Two
  of those rules were wrong in the first draft and are worth naming: untitled
  buffers were being discarded because the comparison used the snapshot time
  instead of the file's mtime, and "this widget is clean" was treated as "this
  text is saved", which let an empty tab restored for the same URI delete
  another session's unsaved work. Clearing a backup now needs evidence — the
  text on screen is the text that was stored, or it is what is on disk.
- Recovery runs from Theia's `onDidInitializeLayout` hook, not `onStart`. A tab
  opened before the tab bar is initialized is one the layout then overwrites, so
  the second launch after a recovery would restore the buffer and immediately
  lose the tab again.
- The `backup` e2e suite covers the whole loop in a real browser: nothing is
  written while typing, a copy appears once typing pauses, the text and the
  dirty mark come back after a reload, a recovered buffer stays protected
  against a second crash, saving clears the copy while a saved file is never
  offered back, and Theia's own beforeunload prompt still guards the reload.
- `e2e/toolbar.cjs` now answers the beforeunload prompt before reloading. It
  never had to: nothing was dirty at that point. Now that recovery leaves a
  recovered buffer dirty on purpose, puppeteer's unanswered prompt hung the
  navigation until it timed out.

## 2026.9.28 (Shortcuts that survive a browser)

- **The chords a browser claims no longer cost you the feature.** `Ctrl+N`,
  `Ctrl+W`, `Ctrl+Shift+W` and `Ctrl+O` are intercepted by the browser before
  the page ever sees them, so a web Notepad++ was quietly missing New, Close,
  Close All and Open From This Computer on the keyboard. Each now has an
  alternate the browser leaves alone: **`Ctrl+Alt+N`**, **`Ctrl+F4`** (the same
  chord Notepad++ itself uses for Close), **`Ctrl+Alt+Shift+W`** and
  **`Ctrl+Alt+O`**. Nothing was taken away — the original four chords stay bound
  and keep working in the desktop app, where no browser is in the way, and every
  command is in a menu whether or not any chord reaches it.
- **`Ctrl+=` / `Ctrl+-` / `Ctrl+0` zoom the text, not the window.** These are
  Zoom In / Zoom Out / Reset Zoom in Notepad++ and page zoom in every browser,
  and pressing them with a document open used to grow the whole page. The
  division is by focus: with the editor focused the text grows and the page
  does not; with the menubar, tab bar or file tree focused the browser keeps
  its own page zoom, because that is what was asked for. `Alt` is never treated
  as a zoom chord, since `Ctrl+Alt` is `AltGr` on Windows layouts.
- **`Settings ▸ Shortcut Mapper` is now in the menu**, so every registered
  chord can be listed and rebound from the UI rather than only discovered by
  trying them.
- **Documented what is actually reserved, and what was verified.** The user
  guide gains a table of the browser-claimed chords, the Notepad++ meaning, and
  the alternate to use. It also states the limit honestly: Puppeteer injects
  keys over the DevTools protocol, which bypasses browser accelerator handling,
  so the automated tests cover the alternates and the editor/page zoom split
  rather than pretending to measure the browser's accelerator table.
- New `src/common/zoom-chords.ts` decides which keys are editor zoom chords as
  a pure function, with unit tests covering both spellings of Zoom In, Meta on
  macOS, the `AltGr` exclusion and the chords it must leave alone. The keydown
  listener could not be unit tested: Theia `preventDefault`s on the same node
  in the same phase for every chord it handles, so a listener under test could
  only ever observe Theia's answer.
- The `menus-shortcuts` e2e suite covers `Ctrl+Alt+N`, `Ctrl+F4`,
  `Ctrl+Alt+Shift+W` (including the dirty-document prompt), the `Ctrl+Alt+O`
  file picker, the Shortcut Mapper entry, and editor text growing and resetting
  while `devicePixelRatio` stays put.

## 2026.9.27 (Files on your own computer)

- **Open and save files on the disk you are sitting at.** A Notepad++ user
  reads `File ▸ Open` and `File ▸ Save` as "my own disk". Notepadia is served
  by another machine, so those commands only ever touched the *server's*
  workspace and a remote user had no way at all to read a file off their
  laptop or get one back. Three new File menu entries, with names that say
  which storage they use:
  - `Open From This Computer...` reads one or more files from
    your disk into new tabs.
  - `Save To This Computer...` writes the current tab to your disk and leaves
    the tab alone.
  - `Upload to Workspace...` copies a file from your disk into the server
    workspace, where the Files tree, Find in Files and the rest of the
    workspace-aware features can see it.
- **A tab opened from your disk is really backed by your disk.** On Chromium
  the picked `FileSystemFileHandle` is remembered per tab, so ordinary Ctrl+S
  writes straight back to the same file instead of falling through to Theia's
  Save As dialog. Every other tab — workspace files, `new 1`, anything without
  a handle — keeps Theia's own save behaviour untouched. The tab is titled
  with the real file name rather than `new N`, and a second copy of the same
  name opens as `notes (2).txt`.
- **Firefox and Safari degrade cleanly.** Without the File System Access API
  the open route becomes a hidden `<input type="file" multiple>` and the save
  route becomes a Blob download, so the round trip still works. The API is also
  feature-detected at call time, so an insecure context (`http://` without
  localhost) falls back instead of failing.
- **A cancelled picker is not an error.** Dismissing the dialog does nothing
  at all. A refused write permission produces a message that names the file
  that was not saved.
- **The dead `Upload Files...` / `Download` File menu entries stay hidden, and
  are now replaced by working equivalents.** Both of Theia's commands are only
  enabled when a node is selected in the Files tree, so as File menu entries
  they could never run.
- New `src/common/local-files.ts` holds the name arithmetic (tab naming,
  dedupe, save-name suggestion) and the picker error triage as pure functions
  with unit tests. A new `local-files` e2e suite (26 suites total) drives the
  upload/download fallback end to end: a local file opens in a correctly named
  tab with the right content, `Save To This Computer...` fires a real download
  whose file lands on disk with the document text, Ctrl+S on a handle-less tab
  does not silently download, and `Upload to Workspace...` writes the file into
  the server workspace.

## 2026.9.27 (Notepad++ tabbed Find dialog)

- **One modeless Find dialog, four Notepad++ tabs**: `Ctrl+F`, `Ctrl+H`,
  `Ctrl+Shift+F` and `Ctrl+M` all open a single floating dialog with **Find**,
  **Replace**, **Find in Files** and **Mark** tabs, replacing Monaco's inline
  find widget and Theia's separate search-in-workspace entry points. The
  dialog is not modal, so the document stays editable underneath, and `Escape`
  closes it from the editor, the menu bar or anywhere else in the workbench.
- **Find and Replace**: `Find Next`, `Count`, `Find All in Current Document`
  (which selects every hit, as Notepad++ does) and `Find All in All Opened
  Documents`; `Replace`, `Replace All` and `Replace All in All Opened
  Documents`, all of which are ordinary undoable edits. `Replace All` targets
  the *current* document rather than whichever editor happens to be first in
  the list. The Find tab prefills the word under the caret and reports
  `2 of 4` / `4 results on current document` in its status line.
- **Find in Files**: `Filters` and `Directory` narrow the workspace search
  (the directory is resolved against the workspace root and searched including
  its sub-folders), `In hidden folders` includes dot-folders, and
  `Find All` / `Replace All` drive the existing search-in-workspace backend —
  `Replace All` runs the search and then replaces across its results. The
  search mode is translated onto the backend's own flags, so Regular
  expression and Match case work here too.
- **Mark**: the tab carries `Mark All`, `Clear All Marks`,
  `Select and Find Next`, the five Notepad++ mark styles and a
  `Purge for each search` option that now controls purging on its own (Mark All
  used to purge unconditionally). The same three actions stay available under
  a restored `Search ▸ Mark` submenu, which opens the dialog on its Mark tab
  and runs the action.
- **Honest controls**: `. matches newline` is shown disabled with a tooltip
  explaining that the editor's search engine matches within a single line,
  and `In all sub-folders` is shown checked-and-disabled because a Directory
  search always includes sub-folders — neither is a checkbox that silently
  does nothing.
- New `NotepadiaFindState` shares the find options (mode, case, whole word,
  backward, wrap, in-selection) between the dialog and the search-mark engine,
  and `src/common/find-options.ts` holds the pure search-mode translation with
  unit tests. A new `find-dialog` e2e suite (25 suites total) covers the tabs,
  counting, wrap-around, in-selection stepping, regex mode, Replace All, undo,
  persistence, the mark styles, Escape, and F3/Shift+F3 continuation.

## 2026.9.25 (Notepad++ status bar parity + real INS/OVR overtype mode)

- **Live Notepad++ status bar fields**: the status bar now shows the
  document length and line count (`length : 1,234  lines : 56`), the caret
  position as `Ln : 3  Col : 12  Pos : 47` (1-based line/column with the
  0-based, thousands-grouped character offset) and the selection size as
  `Sel : 18 | 2` (characters | lines, summed across all cursors) — all three
  formatted exactly like Notepad++ and updated live from the model. The whole
  bar re-renders once per animation frame, so it stays responsive in large
  files.
- **Real INS/OVR overtype mode** (previously a hard-coded `INS` label): the
  `Insert` key — or a click on the mode indicator — toggles between insert
  and overtype. In OVR the caret becomes a block and typed characters
  replace the character under the cursor instead of inserting (typing at the
  end of a line continues to insert). Implemented with a capture-phase
  keydown interceptor on the editor that routes printable keystrokes through
  Monaco's `executeEdits`, so undo, selection and IME handling are
  unaffected. Uses `@theia/monaco-editor-core`'s `Range`, `Position`,
  `getValueLengthInRange` and `setPosition` APIs.
- New pure formatters `formatCaret`, `formatSelection` and `formatLength`
  (`src/common/status-fields.ts`) with unit tests, plus a `status-bar` e2e
  suite covering the length/selection/caret fields and the INS→OVR→INS
  overwrite behavior (24 suites total).

## 2026.9.24 (Notepad++ default behavior profile + persistent Document Map)

- **Notepad++ default behavior on a cold profile** (`theia.frontend.config.preferences`
  in both apps): word wrap off, 4-wide real tabs (`insertSpaces: false`,
  `detectIndentation: false`), no auto-closing brackets/quotes/surround, no
  suggestions while typing or on trigger characters, formatting off on
  paste/type, no trailing-whitespace trim, whitespace/control characters
  hidden, line numbers on, rulers empty, autosave off.
- **Notepadia's own preferences** now ship as a `PreferenceContribution`
  (`notepadia-preference-contribution.ts`), so `notepadia.toolbar.visible`,
  `notepadia.statusBar.visible`, `notepadia.tabBar.multiLine`,
  `notepadia.documentMap.visible`, `notepadia.session.restore` and
  `notepadia.search.extendedMode` are visible and editable in Settings.
- **Persistent Document Map**: the View > Document Map toggle now writes the
  `notepadia.documentMap.visible` preference (User scope) and mirrors it into
  `editor.minimap.enabled`, so the minimap state applies to every open editor
  and survives opening a second tab and a page reload (previously one editor's
  live settings were changed in place and lost).
- **Notepad++ untitled naming**: `File > New` (Ctrl+N) opens `new 1`, `new 2`,
  ... in plain text with no extension, through a `NotepadiaUntitledResourceResolver`
  rebinding the core `UntitledResourceResolver`.
- e2e: cold-profile default now asserts `Tabs: 4`; View-menu suite asserts the
  Document Map persists to a second editor tab and across a reload. The e2e
  runner uses a per-run `THEIA_CONFIG_DIR` so suites always start from a cold
  profile.

## 2026.9.23 (WS-A visual identity: themes, shell chrome, toolbar, tab bar)

- **Notepad++ tab bar fidelity**: tabs show Notepad++'s icon states — a red
  floppy for modified, a blue floppy when saved, a padlock when read-only —
  replacing the VS Code dot. Right-clicking a tab opens the Notepad++ menu
  (Close, Close All BUT This, Close All to the Left/Right, Save, Save As...,
  Print, Copy File Path/Name/Directory Path) instead of VS Code's tab menu.
  Middle-click closes a tab. `View > Tab Bar > Draw Close Button` toggles the
  always-visible close button on tabs.
- **Notepadia Classic theme layer**: a light theme keyed to Notepad++'s
  defaults (white editor, grey gutter, black text) and a dark counterpart,
  both registered with Monaco; all styling now lives in one extension-owned
  stylesheet layer using Theia color tokens. `Notepadia Classic` is the
  default on a cold profile.
- **Shell chrome reduction**: the activity bar, right panel, breadcrumbs,
  minimap and non-Notepad++ status bar items are hidden by default;
  `View > Folder as Workspace` brings the left panel back.
- **Notepad++-style toolbar**: a 26px icon toolbar under the menubar
  (file, print, clipboard, undo/redo, search, zoom, view toggles, macros)
  with tooltips, roving-tabindex keyboard navigation and `aria-pressed`
  states; `View > Toolbar` persists.
- **Extended search mode**: Search > Mark respects a Search Mode submenu
  (Normal / Extended / Regular Expression); extended mode expands Notepad++'s
  `\n \r \t \0 \xHH \oOOO \dDDD \bBBBBBBB` escapes to literals
  (`src/common/extended-search.ts`, unit tested).
- **Character Panel** (Edit > Character Panel): a keyboard-accessible ASCII
  and symbol grid that inserts the picked character at the caret.
- **Named sessions** (File > Save Session... / Load Session...): session
  files persist the open tab set, order, active tab, caret positions and
  bookmarks (`src/common/sessions.ts`, unit tested).
- **Print** (File > Print, Ctrl+P): renders the document into an iframe with
  syntax colors, line numbers and header/footer variables before opening the
  print dialog.
- e2e grew to 23 suites.

## 2026.9.18 (unit tests)

- `yarn test` is no longer a no-op: the Notepad++-style logic is extracted
  into dependency-free pure modules under `extensions/notepadia/src/common`
  (`blank-ops`, `column-editor`, `macro-steps`) and covered by 44 Node test
  runner assertions (`node --test`), wired into `yarn test` (extension builds,
  then runs the tests) and as a step in `e2e.yml`.
- The extraction is pure refactoring: the browser contributions now import the
  same functions, and all 16 e2e suites still pass after the move.

## 2026.9.18 (M23)

- New top-level **Macros** menu with a Notepad++-style macro editor:
  `Record Macro...` / `Stop Recording` / `Discard Recording` / `Run Macro` /
  `Clear Macro`. Recording captures typed text, pastes and deletes as ordered
  steps (content changes, decomposed into type/delete actions); playback
  replays them from the current cursor position. A `REC` indicator shows in
  the status bar while recording, and Run/Clear are enabled only when a
  macro exists.
- **Edit ▸ Column Editor...** (`Line Operations` submenu): inserts text,
  sequential numbers (with optional leading zeros) or one cycled character
  of repeated text down the lines spanned by the current selection —
  including rectangular Alt+drag block selections.
- **Edit ▸ Blank Operations** submenu: `TAB to Space`, `Space to TAB`,
  `Trim leading and trailing space`, `Trim trailing space`, `EOL to space`,
  `Remove unnecessary EOL and trailing spaces` (empty selections operate on
  the whole document). `Line Operations` also gains `Split Lines` (word-aware
  wrap at 80 columns) and `Remove Consecutive Duplicate Lines`.
- **Search ▸ Mark** submenu: `Mark` / `Mark All` color every occurrence of
  the current search term (selection first, otherwise the Find widget's
  term) in one of five alternating styles; `Clear Marks` removes them;
  `Select and Find Next` selects the next occurrence and keeps adding matches
  without leaving the menu.
- **View ▸ Document Map** toggles the Monaco minimap for the active editor.
- e2e grew four new suites (`column-editor`, `blank-ops`, `search-mark`,
  `macros` → 16 total) covering the dialog inputs, byte-exact blank/spaces
  transforms, mark decorations and macro record→clear→replay.

## 2026.9.19

- First release under the new **date-based versioning** scheme
  (`YYYY.M.D`): the repo stays at `0.0.0` and the build version is generated
  by `scripts/set-build-version.mjs` (and injected by `package-electron.mjs` /
  CI) at package time, so no committed version bump is needed.
- Notepad++ editing essentials: new `Search`, `Encoding`, `Language`,
  `Settings` top-level menus plus a `Line Operations` submenu and a
  `Convert Case` submenu under Edit.
- File menu now offers New / Open / Save / Save As / Save All / Close /
  Close All / Close All But Active.
- Edit operations implemented through Monaco editor actions: duplicate line,
  delete line, move line up/down, join lines, indent/unindent, comment
  toggle, and case conversion.
- Ctrl+D (duplicate line) and Ctrl+L (delete line) now override Monaco's
  multicursor find and line-expansion defaults. Editor input is forced onto
  the classic textarea path (`editor.editContext: false`) so Theia-level
  chords fire deterministically; Monaco dynamic keybindings are bridged as a
  fallback.
- Ctrl+J join lines and Ctrl+Shift+U uppercase keep Monaco-level behavior via
  the Monaco keybinding bridge.
- Unsaved-change confirmation when closing dirty editors (Save / Don't Save /
  Cancel) for single-tab and Close All; `file.upload`-based OS drag-and-drop
  hint with an "Upload Files..." action.
- Test workspace recommends `files.autoSave: "off"` for Notepad++ semantics.

### Encoding conversion

- Functional `Encoding` menu backed by Theia's iconv-lite pipeline:
  Encode in UTF-8 / UTF-8 BOM / UTF-16 LE / UTF-16 BE, Convert to ANSI
  (Windows 1252), Reload as UTF-8, plus the built-in Change File Encoding
  quick-pick (reopen or save with any supported encoding).
- BOM auto-detection on open for UTF-8 BOM, UTF-16 LE and UTF-16 BE files.
- Status bar now reports the active editor's real encoding and EOL; the
  encoding entry is clickable to change encoding.
- Worked around a Theia write-path quirk where `utf8bom` was collapsed to
  `utf8` (bytes patched with the EF BB BF prefix after the encode).

### EOL conversion

- `Edit ▸ EOL Conversion` submenu with `Convert to Unix Format (LF)` and
  `Convert to Windows Format (CRLF)` (Monaco `setEOL`, undoable).
- `Change Line Endings...` quick-pick, also bound to the clickable EOL entry
  in the status bar.
- Status bar EOL/encoding entries now refresh on content changes as well as
  encoding changes. CR files are detected and reported but not convertible
  (Monaco has no CR line model).

### Recent Files

- `File ▸ Recent Files` lists the most recently opened documents (most recent
  first, deduplicated, capped at 15) with `Clear Recent Files`.
- History persists across reloads via localStorage; selecting an entry
  reopens it and bumps it to the top.

### Bookmarks

- `Ctrl+F2` toggles a bookmark on the current line (`F2` / `Shift+F2` jump to
  next/previous bookmark with wrap-around).
- `Edit ▸ Bookmarks` submenu with Toggle/Next/Previous/Clear All.
- Bookmarks render as a glyph in the line-number gutter (Monaco decoration
  collection, one per editor, updated in place).

### Language menu

- Functional `Language` top-level menu: `Change Language Mode...` (wraps the
  built-in quick-pick, whose own registration hides it from palettes/menus)
  plus a curated Notepad++-style list, each entry switching the active editor
  via `setLanguage`.
- The build ships almost no registered languages, so the listed languages are
  registered at startup with their file extensions (gives auto-detection for
  `.js`, `.scala`, etc.) and lightweight Monarch tokenizers (keywords,
  strings, comments, numbers). Registration is skipped for ids that already
  exist (e.g. `plaintext`, `jsonc`).
- Status bar shows the friendly language name of the active editor and is
  clickable to change language mode; it refreshes on language changes.
- JSON added to the curated list with a dedicated Monarch tokenizer
  (double-quoted strings, numbers, true/false/null literals, structural
  punctuation and bracket nesting) and auto-detection for `.json`/`.jsonc`/
  `.json5`.
- PowerShell added with a dedicated Monarch tokenizer (`#` and `<# #>`
  comments, `@`-here-strings, single/double-quoted strings, `$variables`,
  `Verb-Noun` cmdlets, operators and if/elseif/for/finally keywords) and
  auto-detection for `.ps1`/`.psm1`/`.psd1`/`.pssc`.

### CI and automated e2e

- New `.github/workflows/e2e.yml`: on every push/PR it runs `yarn lint`,
  `yarn build`, then `yarn test:e2e` (all 10 Puppeteer suites) on
  ubuntu-latest with Node 24, a 45-minute job timeout, a cached Puppeteer
  Chrome download, and an artifact upload of test logs/screenshots on
  failure.
- `yarn lint` is no longer a no-op: the `notepadia` extension now lints
  `src/**/*.ts` with ESLint 10 + typescript-eslint (flat config) and passes
  clean.
- The e2e runner now persists per-suite logs, a `results.json`, and a
  `status.txt` to `e2e-artifacts/` (gitignored), and failing suites also
  capture browser screenshots and console errors.
- The runner pre-flights the port and refuses to run against a stale Theia
  server, and fails fast if the backend exits early.

### Desktop packaging

- First Linux distributables: `applications/electron` now yields
  `dist/Notepadia-0.1.0-x86_64.AppImage`,
  `dist/Notepadia-0.1.0-x86_64.rpm`, and
  `dist/Notepadia-0.1.0-amd64.deb` via
  `yarn build:prod` + `npx electron-builder --linux <target> -p never`
  (Electron 42.8.1, native addons rebuilt, production bundle inside
  `resources/app.asar`).
- Documented packaging pipeline (and the outstanding icon/desktopName polish)
  in `docs/architecture.md`.

### Document list panel

- New `View ▸ Document List` toggle opens a right-side panel
  (`notepadia.documentList`) listing every open document sorted by filename,
  with a filter input, click-to-focus, active-tab highlighting and a dirty
  indicator per entry.

### Spaces vs tabs

- `View ▸ Tab Size` gains `Insert Spaces` and `Use Tabs` toggles (wired to
  `model.updateOptions({ insertSpaces })` and persisted through the preference
  service); the status bar shows the current `Spaces:`/`Tabs:` mode.
- Fixed a latent tab-size bug: `control.updateOptions({ tabSize })` is a
  no-op, so tab size is applied via `model.updateOptions({ tabSize,
  indentSize })`.

### Product icons

- Added a pink, Notepad-style product icon (`applications/electron/build/
  icon.svg`) and generated `icon.png`, `icon.ico`, `icon.icns` and an
  `icons/` PNG size set via `build/generate-icons.mjs`;
  `electron-builder.yml` now wires them into win/mac/linux packaging, and the
  browser app injects the same artwork as a runtime favicon.

### Windows packaging and file associations

- `applications/electron` now produces a Windows NSIS installer and a
  portable package (`yarn package:win`), with file associations for
  `.txt .log .ini .csv .json .xml .html .css .js .py .java .c .cpp .h .rs
  .go .sh .ps1 .md .sql .yaml/.yml`.
- Double-clicking an associated file opens Notepadia with that file loaded
  (OS file-open routing into the editor).
- Root helpers `yarn package:win` / `package:linux` / `package:mac` added
  (all local builds use `--publish never`).

### Automatic updates

- `electron-updater` integrated into the desktop app, fed by GitHub Releases
  (`publish.provider: github` in `electron-builder.yml`).
- The electron-main process configures `autoUpdater` (auto-download,
  install-on-quit) and reports status over Theia's Electron IPC; the frontend
  exposes `Help ▸ Check for Updates...`, shows download progress, and prompts
  to restart when an update is ready.
- Windows NSIS installer now uses a fixed install directory
  (`allowToChangeInstallationDirectory: false`) so updates can always find
  the app.

### Release workflow

- New `.github/workflows/release.yml`: triggered by `v*` tags (or manually),
  it builds and publishes installers on parallel Windows/Linux/macOS runners
  (`--publish always`, version derived from the tag).
- The workflow runs in three phases — **prepare** (creates the draft GitHub
  Release once, so the parallel build jobs never race on release creation),
  **build & publish** (the per-OS matrix uploads installers + update
  manifests into that draft), and **finalize** (publishes the draft
  automatically so `electron-updater` can serve it). No manual publish step.
- macOS artifacts (DMG/zip) build **unsigned** in CI
  (`CSC_IDENTITY_AUTO_DISCOVERY=false`); code-signing/notarization awaits an
  Apple Developer ID certificate.
- The native-module rebuild step excludes `node-pty` on Windows CI: it ships
  Electron-compatible N-API prebuilds, and its `binding.gyp` requires
  Spectre-mitigated MSVC libraries (MSB8040).

### macOS build in CI

- Windows/Linux jobs are always unsigned; the macOS job signs + notarizes
  **only when the Apple secrets are configured**
  (`CSC_IDENTITY_AUTO_DISCOVERY` is derived from `secrets.CSC_LINK`). With no
  credentials the macOS DMG/zip build runs unsigned exactly as before — the
  drop-in trigger needs zero workflow changes.
- `mac` config hardened: `hardenedRuntime`, `gatekeeperAssess`, the existing
  entitlements plists, and `mac.notarize` (electron-builder notarizes when
  `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID` exist and skips
  otherwise).
- macOS file associations added as `mac.fileAssociations` — the same 22
  text/source extensions as Windows/Linux render as `CFBundleDocumentTypes`
  in `Info.plist` (this closes the long-standing "plist UTIs not configured"
  gap).
- Because there is no local Mac, `release.yml` now verifies every macOS build
  in CI: `plutil` lints the Info.plist, all associated extensions are
  asserted present, `hdiutil imageinfo` validates the DMG, and — only when
  signed — `codesign --verify --deep --strict` and `spctl -a -vv` must pass.

### Release integrity

- The release workflow now generates a SHA-256 checksum (`*.sha256`) for
  every installer/update-manifest/blockmap artifact, uploaded both as a
  workflow attachment and onto the GitHub Release beside each binary.
- Release docs gained a step-by-step secrets checklist for enabling macOS
  signing/notarization.

### Documentation site

- Added an MkDocs (Material) site published to
  https://mrhunsaker.github.io/notepadia-theia/ via
  `.github/workflows/docs.yml` (GitHub Pages with the "GitHub Actions"
  source).
- Pages: overview, getting started, user guide, architecture (migrated from
  `docs/ARCHITECTURE.md`), development, packaging, releases & updates.
- README now badges and links the docs site and the release/docs workflows.

## 0.1.1 (unreleased)

- Added `applications/browser`: browser-first development application served at
  `http://localhost:3000`. `yarn build`/`yarn start` now default to it.
- Root scripts reworked: `build`, `start`, `watch` target the browser app;
  Electron remains available via `build:electron`, `start:electron` and
  `build:all`.
- Added `react`/`react-dom` as direct application dependencies (peer
  dependencies of `@theia/core`).
- Removed stale Yarn Berry artifacts (`.pnp.cjs`, `.pnp.loader.mjs`,
  `.yarn/unplugged`) that prevented esbuild from resolving packages.
- Linux packaging precedence set to AppImage, then RPM, then DEB; desktop entry
  file associations added.
- CI now builds the browser application on Linux and uploads its artifacts.
- Updated README, architecture notes, artifact manifest and continuation prompt.

## 0.1.0

- Rebased the product baseline on Theia 1.75.0.
- Node.js 24+ baseline.
- Electron 42.8.1 baseline.
- Added buildable monorepo structure.
- Added Notepadia Theia extension.
- Added Notepad++-style menus, commands, shortcuts and status bar.
- Added Electron Builder configuration.
- Added environment verification and CI.