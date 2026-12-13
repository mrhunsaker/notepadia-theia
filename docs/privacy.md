# Notepadia Privacy Policy

**Effective date: December 13, 2026**

This policy describes the data practices of the Notepadia application published by Michael Ryan Hunsaker (the "publisher"). It applies to the Notepadia browser and desktop (Electron) applications. It does not replace the privacy policies of services that you independently use with Notepadia, such as GitHub, your browser, your operating system, or a server on which you choose to run the browser application.

## Summary

Notepadia is an editor, not an account-based cloud service. It does not require a Notepadia account and does not provide publisher-operated document synchronization or a publisher-operated document-storage service.

The application handles document text and related information to provide editing, recovery, session, clipboard, and workspace features. Some of that information is retained locally. The desktop application contacts GitHub Releases to check for application updates. The current application source does not implement first-party usage analytics, advertising, or telemetry collection.

## Information the application accesses and processes

Depending on the features you use, Notepadia may access or process:

- **Document content:** text you create, open, edit, paste, search, print, or save. The editor processes this content to provide editing and related functions.
- **File and workspace information:** file names, paths, workspace locations, and file contents needed to open, display, search, and save files. In the desktop application, local-file operations use operating-system dialogs and the local filesystem. In the browser application, local-file access uses browser file pickers and permissions where supported.
- **Recovery data:** a local copy of each eligible document with unsaved changes, used to restore work after a crash or restart.
- **Clipboard history:** the session's most recent 20 copied text entries, held in application memory so you can paste a previous entry.
- **Session and editor state:** when you explicitly save a named session, the session file contains the open-tab set and order, active tab, caret positions, and bookmarks. Recent-file history, preferences, and other editor state may also be stored in the application or browser profile. File paths and caret positions can reveal information about your work.
- **Update information:** the installed application version and the network request information needed to check for and download releases.

Notepadia does not need access to document contents for update checks. Document contents are not included in update-check requests by Notepadia.

## Local storage and retention

### Unsaved-document recovery

Notepadia writes a recovery copy of an eligible unsaved document to the application's local IndexedDB storage after a short pause in typing. This is intended to recover work after an unexpected close. The copy is cleared when the document is saved or discarded. Oversized documents may be excluded from recovery.

The recovery copy remains in the local application/browser profile while it is needed. It is not a remote backup and is not sent to the publisher by the recovery feature. If you uninstall the desktop application, delete its profile data, clear the browser's site data, or otherwise remove the relevant application storage, recovery copies may be deleted. Do not rely on recovery storage as your only copy of important work.

### Clipboard history

Clipboard history retains up to the last 20 copied entries in memory for the current application session. It is not designed as a persistent clipboard archive and is cleared when the session ends (for example, when the application closes or the browser page is reloaded). Clipboard content may be sensitive; clear the history or end the session when appropriate.

### Named sessions, recent files, and preferences

A named session is written to the location you choose and remains there until you delete or overwrite that file. It includes open-tab and editor-position metadata, including paths and bookmarks. Treat session files as potentially sensitive.

Recent-file history and editor preferences may persist in local application/browser profile storage. Recent-file history can be cleared using the application's **Clear Recent Files** command. Preferences and other profile data can be removed by clearing the relevant application data or browser site data; doing so may reset settings and remove locally stored recovery information.

Files saved to a workspace or to your computer remain there until you or an administrator deletes them. Notepadia does not control the retention or backup policies of the filesystem, workspace host, browser, operating system, or storage provider.

## Processing and transmission

Notepadia processes document text locally in the editor to provide editing, search, replace, syntax highlighting, printing, and related functions.

In the desktop application, files opened and saved on your computer are handled through the local filesystem. Notepadia does not send those document contents to the publisher as part of ordinary editing.

The browser application can work with two distinct locations: files on your own computer, accessed through browser file APIs and permissions, and files in the workspace served by the host running the application. If you open, upload, edit, search, or save files in a server workspace, the relevant file content and operations necessarily pass between your browser and that workspace host. The host's operator controls its infrastructure, access, logs, backups, and retention. Review that operator's privacy and security practices before placing sensitive material in a hosted workspace.

Notepadia does not provide a publisher-operated cloud account, document sync, or document-sharing service. Any sharing or transmission you initiate through other software, workspace integrations, or operating-system features is governed by those services and your actions.

## Updates and network requests

The packaged desktop application uses electron-updater to check GitHub Releases for updates. It performs a check shortly after startup and when you choose **Help > Check for Updates**. The check contacts GitHub's release/update endpoints and necessarily discloses ordinary request information to GitHub, such as your IP address, request headers, and the release resource being requested. The update service also handles version and release metadata.

Automatic downloading is disabled: when an update is available, the application offers it in the update dialog and downloads it after you choose to proceed. The update binary is downloaded from the configured GitHub release distribution. GitHub processes these requests under its own privacy policy and service terms. Notepadia does not send document text, clipboard entries, or named-session contents as part of its update checks.

The browser application may also make network requests to the server from which it is served and to the workspace host you use. The publisher does not receive browser-workspace content unless the application is deployed on infrastructure the publisher operates; the operator of the actual deployment controls its server-side processing.

## Analytics, telemetry, and advertising

The current Notepadia application source does not implement first-party usage analytics, advertising, or telemetry collection. It does not intentionally transmit document contents, clipboard history, or named-session contents to an analytics service.

This statement concerns telemetry implemented by Notepadia itself. It does not mean that every network request is anonymous or that third parties collect no information. GitHub, the browser, the operating system, hosting providers, and network infrastructure may process connection, diagnostic, crash, or security information under their own policies. Build and distribution dependencies may also have their own behavior; this policy does not supersede their documentation.

## Sharing and disclosure

The publisher does not sell personal information collected by Notepadia. Notepadia does not operate a service that shares your documents with other users. Information may be processed by third parties only where necessary for a service you use, such as GitHub update delivery, your chosen workspace host, your browser, or your operating system. Those providers act under their own terms and privacy policies.

## Security

Local storage is subject to the security of your user account, device, browser profile, and filesystem. Named session files and recovery data may contain sensitive information. Use appropriate device protections, restrict access to shared workspaces, and remove local profile data when it is no longer needed. No software or storage method can be guaranteed completely secure.

## Your choices and deletion

You can control much of the information Notepadia retains:

- Save or discard a changed document to clear its recovery copy.
- End the application session to clear the in-memory clipboard history.
- Delete named session files from the location where you saved them.
- Use **Clear Recent Files** to clear the recent-file list.
- Clear the browser's site data or the desktop application's profile data to remove locally stored preferences and other application data. This can also remove unsaved recovery copies and reset settings.
- Delete workspace files using the workspace's file-management controls or ask the workspace administrator to do so.

The publisher cannot remotely delete data stored only on your device or on a third-party workspace host.

## Changes to this policy

This policy may be updated when Notepadia's features or data practices change. The effective date at the top identifies the latest revision. The canonical policy URL is:

https://mrhunsaker.github.io/notepadia-theia/privacy/

## Contact

For privacy questions about Notepadia, contact the publisher through the [Notepadia GitHub repository](https://github.com/mrhunsaker/notepadia-theia). Do not include private document contents, credentials, or other sensitive information in a public issue.
