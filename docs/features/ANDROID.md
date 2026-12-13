<a id="android-初版"></a>

# Early Android build

**English** · [简体中文](ANDROID.zh-CN.md)

Notdown Android is located in the same repository as the desktop version and uses the same npm dependencies, document model, ProseMirror / CodeMirror editing workspace, Markdown codec and vault core. Android native projects are managed by Capacitor; the project is not split into monorepo, nor is a set of editors or saving rules copied.

<a id="当前能力"></a>

## Current capabilities

- Connect to a cloud vault created on your computer and keep an offline copy in the application private directory. Create pages and subpages, edit titles and text, and search by title and content.
- Browse Page, Source, Outline and Mind map views. Open the notebook Graph, manage page icons, parents and properties, use Favorites, duplicate pages, preview and restore local history, and restore pages or data sources from Trash.
- Browse the Vault as cards or a list, preview saved content and local images, follow backlinks, and use the attachment library to upload, preview, reuse and export local files.
- Click-and-click formatting toolbar, block type selection, and image attachments; image previews use temporary display addresses, and relative attachment paths are still saved in the file.
- Automatically save during editing and keep window-independent recovery drafts. If the versions do not match, the original text and proposal will be retained and automatic retry will be stopped; the interface can save the draft as a new page.
- Import `.md`, `.markdown`, `.rmd`, `.qmd` files and keep the complete source code. Interpreter execution of R / Quarto requires desktop.
- Export the vault ZIP, including `pages/`, `metadata.json`, attachments, history and unknown files; ZIP recovery is completed on the computer and then synchronized to the mobile phone. The mobile phone does not create an independent vault through ZIP import.
- Android Back dismisses the keyboard or the open dialog or tool panel first. From a page, Back saves pending edits and retraces the pages and views visited in the current notebook. At the first page, Back sends the app to the background. You can also tap **Hide keyboard** to keep editing the current page.
- Notebook options → Cloud sync provides experimental multi-device synchronization, reusing the desktop synchronization engine and conflict handling; for configuration and scope, see [ cloud synchronization instructions ](CLOUD-SYNC.md).

<a id="安装与使用"></a>

## Installation and usage

Target Android 8.0 / API 26 and above. The current product is development and debugging APK, using native debug signatures; there is no official release signature, app store release, or automatic updates yet. For build commands and output locations, see[Development Guide](../architecture/DEVELOPMENT.md#android-development)。

When opening for the first time, you must configure **Cloud sync**, use the same Supabase project or WebDAV account and remote directory as the computer, and then select the cloud vault created by the computer. The phone does not provide the option to create a cloud vault or an independent local vault; it is stuck on the settings page when it has not been configured or the first download fails, and the return key and closing settings cannot be bypassed. If there is no vault in the WebDAV directory, create it on your computer first and synchronize it.

After the first synchronization is completed, enter the editor. Subsequent openings can directly use the local copy. You can still edit when the network is disconnected. After the network is connected, it will be synchronized in the foreground. Disconnecting synchronization will return to the connection settings, and the local files will be retained, but they cannot continue to be edited as an independent library. Already installed old libraries will not be automatically deleted or merged; clearing mobile application data requires the user to explicitly choose, and no deletion records will be sent to the cloud.

Start sync while Notdown is visible. An active session can continue after you switch apps or turn off the screen. Android deep idle can suspend transfers and disable the app’s CPU wake lock. The sync notification shows the last confirmed progress and identifies deep idle when Android reports the restriction. Tap it to return to Notdown. The service and wake lock end when the session finishes. New sessions start only while the app is visible.

On phones that restrict background execution, set Notdown's app battery policy to **Unrestricted**.

Force-stopping the app, removing its task, process reclamation, network loss or Android service limits can still interrupt a session. Open Notdown again to resume from its saved cursor and durable outbox; local revisions and conflicts remain protected. A session has a 90-minute safety limit and also obeys Android's foreground-service timeout. This does not guarantee completion under every manufacturer's battery restrictions.

Tap the notebook name in the top bar, or **Notebook options → Switch notebook**, to select another cloud notebook with the current signed-in account. Supabase lists the account's notebooks. WebDAV lists supported Notdown notebooks in the current remote folder's parent directory, using a single-level directory listing and checking at most 100 child folders. Keep related WebDAV notebooks under the same parent directory. Selection requires cloud access and directory-list permission.

Switching reuses the saved account authentication. Each cloud notebook has a separate private offline copy, sync cursor, conflict history and editor recovery drafts. Pending input is saved before switching. Returning to a downloaded notebook reopens its existing copy, while a new selection completes its first download before editing. Credentials remain in the private sync configuration. The switcher stores only replica identifiers in browser preferences. The Cloud sync screen also offers switching after a first-download failure.

Connecting from Cloud sync after disconnecting also selects a separate offline copy for the chosen notebook. Disconnecting preserves the original copy's ownership and sync state; it does not make its pages, databases or attachments available for upload to another notebook. An unbound older copy with existing content is preserved separately. Previously mixed content is not deleted automatically.

The sign-in form supports password-manager filling through stable username and current-password fields and reads their live values when submitted. Failed sign-in keeps the entered values available for correction. Successful Android sign-in commits the autofill context before clearing the password field. Password-manager and Android WebView combinations still require physical-device acceptance.

During a WebDAV download, the notification and **Cloud sync** show the cumulative number of cloud records checked, including a separate attachment count. The totals include deletion records. The panel also shows the current file’s transferred bytes and the changes downloaded or uploaded in this run. If the first download is interrupted, opening the connected notebook in the foreground resumes it automatically once sync is enabled and any cooldown has expired. Files already saved with matching contents are reused.

Downloaded common resources are compared and written in batches, shared pages are scanned and attributes are updated centrally. Android uses native batch file replacement to reduce cross-language calls; each file retains the original byte verification, and continues according to the recovery log after the batch is interrupted. Attachments, large resources and conflicts still use the corresponding checksum processing path.

Open the page list at the top left. Edits save automatically. The toolbar at the bottom of the screen sits above the keyboard and scrolls horizontally. It includes indentation, moving blocks, **+ / Insert block**, **Aa / Text formatting**, **Turn into**, undo, redo, image insertion and **… / Block actions**. The keyboard button stays on the right. Each button has a touch target of at least 44px.

Tap **•••** below an image to expand, download, caption or crop it. A code block shows its language and **•••** above the first line. Use that menu to copy code, toggle wrapping, choose a language or edit the caption. These menus open at the bottom of the screen. Tapping the code itself places the cursor. Embeds, bookmarks, link previews, synced blocks and AI results use the same menu pattern.

Ordinary pages and database records can be accessed through the upper right corner **Notebook options** center point **Page dialect** The current value of Select Dialect no longer jumps to a separate settings page. The selector uses the same 14 dialects and four groups of sequences as the computer side, with R Markdown and Quarto remaining at the end. Collect and save pending input before switching; stop switching when saving fails or conflicts. Switch to reinterpret the source code of the current page, restore the default extension of the selected dialect, retain unknown settings and text, and do not migrate other pages. If YAML has been declared `syntax` or `bodyFormat`, update these existing covered fields at the same time, retain other fields, comments and line break formats; YAML will not be added automatically if there are no these fields. Importing Markdown gives priority to the valid dialect declared in the file, otherwise press `.Rmd`、`.qmd` or plain Markdown using the default dialect. Changes are saved through the same version verification and draft recovery link; the mobile terminal still does not provide R, Python, Julia or Pandoc execution services. Database list and full database views do not display page dialect entries.

Tap a paragraph to edit it, or hold a word to select text. With the keyboard hidden, hold the blank space beside the text in a block to pick it up. Drag to the blue line and release to place the block. The keyboard stays closed during the move. Drag near the top or bottom edge to scroll, and use **Undo** to restore the previous order.

Swiping before the block lifts scrolls the page. A second finger, a system touch cancellation, or a change to the document cancels the move. Buttons, links and embedded controls keep their usual touch gestures.

The mobile version does not enable the desktop left block handle, box selection, text selection floating format bar or `/` automatic menu. Click **Aa** to switch the current toolbar to the font style secondary column, and return to the previous level on the far left; bold, italics, underline, strikethrough, inline codes and colors can be continuously applied to the selected text or subsequent input, keeping the keyboard and selection. The current style displays the selected state on the button.

**Text color** and **Background color** Open the palettes separately, each with nine colors and **Default**。inPage SelectedDefault Can be removed the corresponding colour;Notdown The text color in the page is removed to retain the background color, the background color is removed to retain the text color, and other styles and unknown attributes are retained. When the font lacks a slanted font, synthetic slanting is allowed to display slanted characters such as Chinese.Source The middle-color panel is used to insert selected color syntax, removing already cutting colorsPage The operation.

Clicking **+** or **Turn into** will hide the keyboard and display two columns of block type selections below the toolbar. **+** Insert a new block below the current block, use it directly when the current block is a blank text block; **Turn into** Convert the current block. The right keyboard button closes the panel and returns to input; closing the panel does not modify the content. The selection is retained before the panel is opened; if the text changes while the panel is open, the old operations will not be applied to the new text.

**Block actions** Displays the current block type and content summary, providing inserting the next line, moving up/down on the same layer, indenting/unindenting, copying, and deleting; inapplicable operations are disabled. Cross-block text selections do not perform single-block operations. Add/delete rows and columns within table cells through the same panel; the table can be scrolled horizontally. The desktop columns are arranged vertically on the mobile phone. The handles for dragging the columns and pictures to adjust the width are not displayed, and the original column and width data are retained.

Source code mode displays the complete file, formatting and insertion still apply to the source code selection, and the single block operation button is disabled. **Import Markdown** Add a page to the currently connected vault; no independent database creation or vault switching entrance is provided. Mobile terminal interactive reference [ Notion official mobile editing instructions ](https://www.notion.com/help/writing-and-editing-basics#on-mobile), the implementation still reuses Notdown's own editor and save logic.

The page list initially shows only top-level pages in their saved order. Tap an arrow to show or hide its children, or tap a title to open the page. Search matches titles and text, including pages inside collapsed branches. Clearing the search restores the branches you expanded. **Notebook options → Favorites** filters the list to favorite pages, and **Show all pages** restores the full list. **Page settings → Parent page** moves an ordinary page with its descendants. Sibling reordering remains a desktop operation.

On a subpage, tap the arrow in the top-left corner to open its parent. The shortcut follows the notebook hierarchy from any entry point and saves pending input before moving up. Use **Notebook options → Databases** or **New database** to browse or create databases.

The page cover extends behind the top toolbar. A custom page icon overlaps the lower edge of the cover. Tap **Add cover** beside the save status or the image button on the banner to choose from the built-in gallery, upload an image, or paste an image link. To clear the banner, open **Change cover** and tap **Remove**. Notdown uses the same cover and crop position as the desktop app. If the page declares its cover in YAML, edit that field in **Markdown source**.

Open the top-right **Notebook options** menu and use **Page view**, directly above **Page dialect**, to choose Page, Markdown source, Outline or Mind map. Android does not offer Split / Source and page. The title area shows the save status without separate Page/Source controls. A successful view selection closes the menu; composition or save conflicts keep the current view and recoverable draft. Outline and Mind map reuse the shared desktop models and display the saved page without editing it. Mind map supports branch expansion, zoom, fit and content previews. **Notebook options → Graph** opens the shared page-link graph, whose nodes open pages.

**Notebook options** also provides **New subpage**, **Duplicate page**, **Page settings**, **Page history**, **Export Markdown** and **Move to Trash** for the current page. Page settings accepts an Emoji or icon name and a JSON properties object. Existing document YAML and Pandoc title blocks continue to override metadata defaults. Database records retain their collection membership and schema checks. Database containers use the database's own settings and cannot be duplicated as ordinary pages.

**Notebook options → Vault** opens searchable Gallery and List views. Gallery uses the desktop card previews (first image, first block, page preview, cover or none), loading visible cards incrementally. View and preview preferences belong to the current offline notebook. Opening a card saves pending editor input first. Saved incoming page links appear as **Backlinks** below the editor and open their source pages.

**Notebook options → Attachments** opens the shared attachment library. Search, type filters, sorting, **This page only**, saved-page references and missing-file indications work against the local notebook. Upload files, insert an existing attachment into the current page, or export the original through Android's system file picker. Preview addresses are temporary; Markdown retains vault-relative paths. References exclude history and unsaved drafts. Local files remain available offline, while remote content requires a connection.

The mobile Graph fills the content area and uses the shared solid parent–child and dashed page-reference edges. Drag to pan or move a node, pinch with two fingers or use **Zoom in / Zoom out**, and tap a node to open it. Graph settings and Fit graph remain available above the canvas. Database subitems and the searchable Timeline **No date** popover reuse the shared desktop implementation; mobile record navigation opens a full page.

**Page history** previews local snapshots, including Markdown, properties and differences. Restoring checks the page revision and preserves the current version. Snapshot creation follows the shared history interval and editing-session rules. Git history requires desktop services. **Trash** restores pages, their hidden descendants and deleted data sources. Android keeps these recoverable files in the vault.

**Export Markdown** saves the complete page source with `.md`, `.Rmd` or `.qmd` as appropriate. Chart **Save chart as…** uses the same system saving channel for PNG and SVG. Android opens the system destination picker, while browser preview downloads the file. Cancelling leaves the page available to edit.

Opening a notebook reads its pages once for the page drawer, databases and references. The note opens while a worker builds backlinks and resolves external mentions from the same parsed Markdown. In large notebooks the drawer renders the rows near the screen. Scrolling and searching still reach every page. Opening a note reads its current Markdown and any record schema together, then loads images and other media. Legacy or renamed files can require a full lookup. Switching pages still captures pending input and preserves revision checks, history and recoverable conflicts.

During sync, Android checks attachment bytes in native storage. A check that finds no changes keeps the current editor and page list in place. Downloaded changes refresh the notebook when the active draft can be updated safely.

Back up the entire vault through **Notebook options → Export notebook ZIP** in the upper right corner. For Android, use the system save file dialog box to select the ZIP location; for browser preview, use the browser download. After decompression, ZIP can be opened on the desktop as a normal Notdown vault. Restore the old ZIP to the computer vault, and then connect to the mobile phone through cloud synchronization.

App private files will be deleted when uninstalling or clearing app data. A backup should be exported before uninstalling. Neither the interface nor the native project applies for permission to access the entire shared storage. The upper limit of a single page is 10 MB, the upper limit of a single picture is 20 MB, and the upper limit of ZIP is 128 MB, 10, and 000 files after decompression. Backup rejects path traversal, duplicate paths, and overlapping files and directories, and does not overwrite existing vaults.

<a id="已知边界"></a>

## Known limitations

- Cloud synchronization requires Supabase or [WebDAV](WEBDAV-SYNC.md); Android uses native network requests. An active sync can finish in the background or with the screen off, but new runs start only while the app is visible. There is no periodic background sync, multi-person collaboration, direct editing of external SAF folders or multi-folder synchronization.
- Mobile uses the shared database views, properties and record editor, with database, field and view creation, filtering, sorting and search. For details, see the [database guide](DATABASES.md#mobile-usage). Native desktop drag interactions, the Notion import wizard, the Windows system Recycle Bin and some block-operation entry points remain desktop capabilities.
- Complex content that can be retained by shared codec can still be opened and edited through source code; citation processing, external transcription, AI settings and Python / R / Pandoc execution that rely on desktop services do not provide mobile running services. Remote attachments or web pages still require a network.
- The browser preview uses independent IndexedDB file storage, and Android uses native private files. Their data are not interoperable; when the native plug-in fails, it will not be returned to the browser storage and pretend to be saved successfully.
- Chrome touch screen simulation and JVM file testing cannot replace Android WebView, real Chinese input method, system file selector, process recycling and low memory device acceptance.

<a id="代码边界"></a>

## Code responsibilities

| Location | Responsibilities |
| --- | --- |
| `src/vault/` | Shared `createVault`, Markdown / metadata save, version and conflict, database and contact storage, recovery and backup |
| `server/vault.ts`、`server/vault-platform.ts` | Node entry assembly, OS path, process lock, atomic file replacement and system recycle bin |
| `src/mobile/` | Mobile interface, draft session, native and browser storage adaptation, ZIP interaction |
| `android/` | Android build, restricted native file plug-in, system file export and life cycle |
| `src/shared/asset-display.ts` | Attachment address resolution for display only, does not override Markdown or node attributes |

The body truth remains `pages/*.md`; `metadata.json` retains unknown fields, and documents YAML/Pandoc title block continue to overwrite the default values. Node and mobile use the same SHA-256 revision and UUIDv5 identity rules. File adaptation only provides system capabilities such as path, reading and writing, locking and submission; business writing is unified through `createVault`.

The mobile terminal coordinates writing through native file locks, and temporary files are replaced atomically after they are written and synchronized; the interruption recovery of Markdown and metadata uses the same transaction log. Browser preview uses Web Locks and IndexedDB transactions. Both retain `baseRevision` verification and do not automatically refresh versions and force retries after conflicts.

The native sync transport lets `GET` and `HEAD` recover stale pooled connections after idle periods. Mutation requests keep transport failure retries disabled; the shared engine retains its original revisions and durable outbox. The active-run service wraps that same engine and does not introduce a second sync implementation.

Native activity pause/resume state gates new runs, including after pending editor saves. WebView visibility alone is insufficient on devices that still report a visible document with the screen off. This gate never cancels an already-running session.

The boundaries of this construction, automation and equipment verification can be found in [ 2026-10-23 verification record ](../verification/ANDROID-2026-10-23.md).

The [2026-11-07 active-sync device record](../verification/ANDROID-ACTIVE-SYNC-2026-11-07.md) covers continuation after Home and screen-off, content integrity, execution cleanup and absence of new background runs on one configured phone.
