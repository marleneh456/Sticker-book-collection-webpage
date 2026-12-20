# Device Sync — Sticker-book-collection-webpage

## Updated Device Sync and Storage Manager

If you already have a valid token and private repository for Sticker Book, keep them. Do **not** create a new token or repository unless yours has expired or no longer has Contents read/write permission. Do not use your Spiral Notepad data repository in place of your Sticker Book repository.

1. Before installing, use Device Sync → Download Local Backup on both devices. Keep the JSON files private.
2. Replace the public Sticker Book website files with this ZIP's contents and push the update. Keep the existing public URL and private data repository unchanged. Do not copy a .git folder from another project.
3. Reload the updated website on the laptop and phone. On the laptop (if it contains the correct complete collection), open Device Sync, enter your existing repository and token, and Connect. Use Upload This Device to explicitly publish that collection if needed.
4. On the phone, open the same public website, enter the same private repository and existing token, and Connect. Choose Download GitHub Copy to explicitly replace the phone's local copy if needed. Confirm only after backing up your phone. Automatic sync optionally checks every 15 seconds while the app is open and idle.
5. Storage Manager is on the cover and in the book menu. It shows book pages, sticker/text count, serialized content size, browser storage used/quota/available, persistence status, local-save status, and provides Refresh usage, Protect storage, Download all pages (complete book JSON including cover/backgrounds), and Retry local save. Use Device Sync → Restore Backup to import the JSON.
6. Storage is local per device; browser quotas are origin-wide and may include other apps. Protect storage is a request, not a guarantee. It does not change GitHub quota. Do not clear browser storage while troubleshooting before making a backup.

The IndexedDB name, keys, page geometry and existing `sticker-book/data.json` GitHub path are unchanged. Legacy v1 backups/shared files still work. Larger books use a version 2 manifest and immutable chunks; update both devices before syncing large books. Chunks and Git history may accumulate; the app never automatically deletes remote files. Sync uses whole-book versions, not an edit merge. Only a successful upload publishes the new manifest. Simultaneous edits require choosing which copy to keep.

Tests for this update: JavaScript syntax checks and mocked GitHub tests for version 1 transfers, manual upload/download, a >24 MiB chunked round trip, and simultaneous-edit conflict protection passed. Browser execution was unavailable in the build environment, so mobile layout, actual storage permissions, and live GitHub authentication still need to be verified on your devices.

## Deploy and configure once
1. Back up your existing website and browser data. Extract the updated ZIP. Copy its contents into the matching existing PUBLIC website repository, preserving your own `.git` folder. Commit and push to the existing GitHub Pages branch. Do not change your website URL or Pages settings.
2. Create ONE separate PRIVATE repository named `website-apps-data` at https://github.com/new. Initialize it with a README. Keep GitHub Pages disabled for this repository. Do not upload any website files into it.
3. Create a fine-grained personal access token at https://github.com/settings/personal-access-tokens/new. Select your account, Only select repositories, `website-apps-data`, and Repository permissions → Contents → Read and write. Metadata read-only is normal. Choose a suitable expiration; keep the generated token in a secure password manager. Never paste it into source code, commit it, or share it.
4. Open your original deployed HTTPS website on the laptop that has your saved content. Open Device Sync, download a local backup, then enter `YOUR-USERNAME/website-apps-data` and the token. Click Connect. Wait for "Synced to GitHub". The app creates `sticker-book/data.json` automatically. Repeat with the other website, using the same repository and token.
5. On iPhone Safari open each original deployed website URL, open Device Sync, enter the same repository and token, and click Connect. If it has existing local content different from the shared copy, download a local backup and deliberately choose which version to keep.

## What syncs
All sticker pages, text, fonts, effects, positions, rotations, uploaded images/GIFs, page backgrounds and custom cover are included. Current page, zoom and floating editor positions remain local. Use one Sticker Book tab per device; the original book storage does not merge simultaneous edits across local tabs. Deselect items and finish presentations/downloads before automatic sync. The original PNG export library and external fonts are unchanged.

## Everyday use
- Keep the website open, connected and visible. Automatic checks run every 15 seconds when you are not editing/dragging. Sync Now checks immediately. Offline changes remain in the original browser storage. Reconnect when online. There is no background sync while the site is closed, and this update does not add offline installation or caching.
- The token is held only in the current page's memory. Re-enter the same valid token after refreshing or reopening the site. You do not need to generate a new token each time.
- If two devices changed since the last sync, neither is silently overwritten. Download a local backup before choosing Keep this device or Use GitHub copy. The selected version replaces the other; there is no automatic merge. GitHub SHA checks protect against stale writes. If a different device writes first, try Sync Now again.
- Restore Backup replaces local content after confirmation and pauses automatic sync. Resume when ready. GitHub stores the current snapshot and commit history; deleting content from the app does not erase it from repository history. Keep this repository private and use a narrowly scoped token.
- The Sticker Book now supports up to 96 MiB of serialized sync data (including encoded images). Books above 24 MiB use verified 4 MiB chunks. Local JSON backups are not subject to this sync limit; memory and browser storage limits still apply. If storage is full, reduce image/GIF size or download backups. GitHub rate limits and free-service limits apply.
- The GitHub Pages website itself is public; your data is private in the separate repository. A browser token is sensitive and should only be entered into your own trusted deployment. Revoke it if it is exposed. No new third-party hosting or app is required.
- Digital Sticky Notes can keep its existing separate `sticky-notes-data` repository and token. No game or simulator is included.

## Verification
JavaScript syntax checks and isolated Chromium sessions with simulated GitHub and browser storage passed two-way transfer, separate data paths and simultaneous-edit conflict resolution. Live GitHub authentication, real IndexedDB/localStorage persistence across browser restarts, and physical iPhone Safari have not been verified. Your deployment and private repository have not been changed by this ZIP.

## Existing Sticker Book: mobile page fit update
Before updating, download a local backup from the laptop (the device that shows the complete book). Update the PUBLIC Sticker Book repository, not the private data repository. Reload the updated site on both devices before using sync.

1. On the laptop, use your original browser window size, open the book, open its top menu, then click **Use Laptop Page Size** and confirm. This adds optional shared page dimensions to the existing snapshot. No sticker position, size, or image data is rewritten by this action.
2. In Device Sync, reconnect using the same private repository and existing valid token if needed. Click Sync Now and check the status. If there is a conflict, back up both devices before choosing the complete version; do not overwrite newer work on either device.
3. On the iPhone reload the updated website, reconnect and click Sync Now. Open the book menu and click **Fit Page**. Close the menu to see the full page. Zoom + to edit smaller stickers, then swipe a blank area to scroll the zoomed page. Fit Page resets the view; orientation changes refit automatically. The displayed zoom percentage is now relative to the fitted page.

Legacy snapshots without page dimensions remain readable. Before setting the laptop dimensions, small screens use a 1280 × 720 reference plus the saved content bounds; this is an estimate, not a reconstruction of the original desktop dimensions. The shared laptop dimensions become the common reference once synced. Existing off-page objects are included in the fitted view based on their size and rotation. A smaller phone cannot show a full desktop-size page at the original physical size, so zoom in for details. View zoom and scroll remain local. Older website versions do not understand shared dimensions; update both devices before syncing. The update does not repair an image that was absent from the synchronized data.

Layout verification for this update: isolated Chromium desktop and iPhone-sized viewport tests with simulated IndexedDB, shared snapshot application, fit, scrolling, orientation and unchanged saved positions passed. Direct browser navigation was blocked; live GitHub Pages, actual iPhone Safari, and full PNG/GIF exports were not verified for this revision.

## Mobile readability update

On a portrait phone, the first visit after this update starts at 150% of Fit Page. Use the always-visible minus, plus, and Fit Page buttons to zoom or see the entire page. Swipe the blank page area to scroll when zoomed in. Zoom is saved locally and never changes synced sticker sizes or positions. The selected item handles maintain a readable screen size, and the mobile text menu includes the layer controls to avoid overlapping panels. The cover buttons match the title font size; Presentation Mode uses a responsive full-screen cover, while book pages retain their original layout and aspect ratio.

No new repository or access token is required. Back up the book before replacing the public site files; then refresh and reconnect on both devices.

## Mobile flip update
Page arrows now animate the visible portion of the page around a screen-centered hinge, including when zoomed or scrolled. The next/previous page turns run for about 600 ms; the new page is centered at the same local zoom. Mobile Presentation Mode keeps its seven-second orbit, with a smaller travel distance to keep slides closer to the visible screen. No sync data or token changes are needed.


### Portrait phone pages
When held upright, the phone expands the local logical page to the browser viewport aspect ratio. The cover and every presentation page fill the available screen. The editing controls overlay the page. Fit Page returns to the full portrait view; zoom remains local to the device. Image aspect ratios and existing shared coordinates are unchanged, so desktop artwork may occupy the upper portion of a taller page. Wallpaper fit settings are retained, and a phone export uses the current portrait page dimensions. The first visit after this update starts at Fit Page rather than the old 150% zoom. Mobile Safari may still show its own browser controls; a website cannot always hide those. No changes to your token or data repository are required.

## Phone full-screen layout update
- Portrait and landscape use the full available browser viewport for the page wallpaper. The shared artwork is uniformly fitted and centered; saved sticker/text coordinates, sizes, rotations and the desktop export dimensions are not rewritten to phone dimensions. Landscape artwork therefore may be smaller than the full screen, especially in portrait.
- The existing menu contains the normal view controls; no extra zoom toolbar is added. The landscape cover is compact and keeps matching title/Open Book/Device Sync font sizes.
- The page wallpaper fills both orientations using the chosen wallpaper fit setting. Presentation and normal page flips also use the full viewport on phones. Safari's own navigation/status bars are outside the site's control.
- Back up your book, update the public website files, and refresh both devices. Keep the existing private repository, token and storage data. Phone zoom starts at 100% on first launch of this revision. The previously saved shared laptop dimensions remain unchanged.
