# Mac App Store Test Plan

Use one of these interactive builds:

- `mas-dev` from `.github/workflows/mas-dev.yml` or `npm run build:mas:dev`
  - Download/unzip `ConfiShare-mas-dev.zip` on a Mac.
  - If Gatekeeper blocks it: `xattr -dr com.apple.quarantine /path/to/ConfiShare.app`
  - The CI smoke test only confirms the renderer starts; it is not a substitute for these checks.
- The App Store Connect build installed through TestFlight on a Mac
  - This tests the Apple-resigned distribution build and is the closest to release.

Do not try to launch the distribution `.app` directly; Apple re-signs it after App Store installation. The `mas-dev` build uses the same sandbox entitlements as the distribution build.

## Test data

Prepare:

- Valid test account
- Separate disposable account for the account-deletion test (do not delete the reviewer's main demo account)
- `.cdc` protected documents containing PDF, image, Office, spreadsheet, and text examples
- `.zip` containing a `.cdc` document
- `.cdc` documents containing legacy `.doc`, `.xls`, and `.ppt` examples
- At least one document with a valid access code
- At least one document with an expired/revoked access code
- A sample file larger than 25 MB, if the product supports it

## 1. Launch and lifecycle

- Launch the app from Finder/Applications.
  - Expected: app opens without a crash; window is usable.
- Close the window with the red button and/or Cmd+W.
  - Expected: app does not crash; no orphan helper processes.
- Click the Dock icon to reopen.
  - Expected: a window is recreated and the app remains usable.
- Quit with Cmd+Q, then relaunch.
  - Expected: app starts cleanly; document list and secure state are loaded.
- Repeat launch/quit three times.
  - Expected: stable behavior, no sandbox-denial crash.

## 2. Sign-in and session persistence

- Sign in online with valid credentials.
  - Expected: success; user session is established.
- Sign out and sign in again.
  - Expected: success.
- Sign in with a wrong password.
  - Expected: clear error; no crash; no unencrypted credentials left on disk.
- Try sign-in with networking disabled.
  - Expected: clear network/offline error, not a hang or crash.
- Sign in, quit the app, relaunch while offline.
  - Expected: the saved session is available through `safeStorage`/Keychain.
- Unlock a protected document, quit, then inspect `documents.json` in the app container.
  - Expected: the real access code is absent from the plaintext document list. The encrypted value may remain in `secure_metadata.json` for offline authorization.
- Inspect the app container:
  - `~/Library/Containers/io.confishare.mac/Data/Library/Application Support/ConfiShare/` (path may vary by Electron userData naming).
  - Expected: no plaintext password/token in `secure_metadata.json`; encrypted values only.

## 3. Account password and deletion

- Register the disposable account in the app and complete email verification.
  - Expected: it can sign in and use the app.
- Open About ConfiShare > Account > Change password. Try an incorrect current password, then a new password shorter than six characters, then mismatched confirmation.
  - Expected: useful errors; the account password remains unchanged.
- Change the disposable account's password using its correct current password.
  - Expected: success message. Sign out, verify the old password fails, and sign in with the new password.
- Open About ConfiShare > Account > Delete my account, then cancel.
  - Expected: the account remains usable.
- Open the confirmation again and choose Delete account while online.
  - Expected: the server confirms deletion, imported local files and saved access data are removed, and the app returns to sign-in.
- Try signing in with the deleted account.
  - Expected: sign-in fails. Confirm server-side associated data is removed or retained only where legally required before claiming full erasure to Apple.
- Include this flow in the App Review recording. Use a separate account so the supplied review credentials continue to work.

## 4. File import

- Use the import picker and select an ordinary PDF or Office file.
  - Expected: the picker is limited to `.cdc` and `.zip`; the ordinary file is not imported.
- In Finder, double-click a `.cdc` file with ConfiShare closed, then repeat with it already open.
  - Expected: ConfiShare opens or comes forward and shows the usual import confirmation; no second app instance remains.
- Sign out, double-click a `.cdc` file, then sign in again.
  - Expected: the import confirmation appears after sign-in, with no protected content shown while signed out.
- Use Finder's Open With menu to send a `.zip` of `.cdc` files to ConfiShare.
  - Expected: the usual import confirmation appears and the archive's `.cdc` files can be imported.
- Import a `.cdc` document.
  - Expected: import succeeds; document appears in the list.
- Import a `.zip` containing a `.cdc` document.
  - Expected: archive is handled as designed; no path traversal or write outside the container.
- Import protected `.cdc` examples containing PDF, Office, spreadsheet, text, and image content.
  - Expected: each imports and opens in its appropriate viewer.
- Import a document with an access code.
  - Expected: access-code prompt/flow works.
- Import a document with an invalid access code.
  - Expected: clear error; no temporary plaintext left behind.
- Quit and relaunch.
  - Expected: imported documents are still listed and openable.
- Confirm the app cannot read an arbitrary file the user did not select.
  - Expected: sandbox denies it; app reports an error rather than crashing.

## 5. Document viewing

For each imported document, verify the correct viewer:

- PDF
  - Expected: PDF renders in the secure viewer.
- PNG/JPG
  - Expected: image renders; copy/drag is blocked.
- DOCX, XLSX, XLS (legacy binary), PPTX, ODT, ODS, ODP, CSV, TXT, RTF
  - Expected: built-in Office/text preview renders.
- `.cdc` PDF
  - Expected: decrypts and renders as PDF.
- `.cdc` DOCX/XLSX/XLS/PPTX
  - Expected: decrypts and renders with the built-in preview.
- Expired/revoked access code
  - Expected: clear DRM error; no content shown.
- Copy, cut, drag, Cmd+C, Cmd+S, Cmd+P inside the viewer
  - Expected: blocked as designed.
- Navigate back to the document list and open a different document.
  - Expected: previous content is replaced; no stale preview.

## 6. Legacy Office limitation

- Import and open a legacy `.doc` or `.ppt`.
  - Expected: a clear message that legacy Office conversion is unavailable in the Mac App Store build and that the user should convert to PDF or DOCX/XLSX/XLS/PPTX.
  - Expected: no `soffice` process is launched.
  - Expected: no crash and no indefinite spinner.
- Confirm legacy `.xls` previews with the built-in spreadsheet viewer.
- Confirm normal DOCX/XLSX/XLS/PPTX still preview.
- In Activity Monitor, confirm no LibreOffice/soffice process appears during any test.

## 7. Secure storage and Keychain

- Sign in; quit; relaunch.
  - Expected: session restored.
- Open a previously authorized `.cdc` document without re-entering the access code, if the product supports cached authorization.
  - Expected: works through `safeStorage`.
- Inspect Keychain Access for the app's item/access group.
  - Expected: an item is created and readable by the app.
- Move the app container aside or use a fresh test user, then relaunch.
  - Expected: app handles the missing secure state without crashing and asks for sign-in/access code again.

## 8. Network access

- Sign in and activate DRM with networking enabled.
  - Expected: API calls to `server.confishare.io` succeed.
- Open a document while offline using a token for the signed-in account and within its granted offline window.
  - Expected: it opens until the earlier of token expiry and access expiry.
- Try the same file with another account, an expired offline token, or the device clock set behind the last observed server time.
  - Expected: offline access is refused without showing document content.
- Reconnect after the sender revokes or expires access, then open the document.
  - Expected: the app refuses access and removes the local copy as designed.
- Try first-time activation while offline.
  - Expected: clear network error.
- Block network access for the app in a test environment, if possible.
  - Expected: clear errors only; no unhandled rejection or renderer crash.

## 9. Sandbox observations

- Confirm the app can read files chosen through the file picker.
- Confirm the app cannot read `/Users/<you>/Documents` or other arbitrary paths without selection.
- Confirm the app writes only inside its container, except user-selected reads.
- Confirm no unhandled sandbox-denial logs cause a crash.
- Confirm helper processes exist and the app functions with sandbox inheritance.
- Try a native screenshot and a ScreenCaptureKit-based capture while a document is open.
  - Record the actual outcome. Electron cannot guarantee capture blocking for newer macOS capture apps.

## 10. Package validation

After building the distribution package:

```bash
npm run validate:mas
```

Expected:

- `RESULT: PASSED`
- `.app` is universal (`x86_64` and `arm64`)
- strict signature verification passes
- app identity is Mac App Distribution/Apple Distribution
- sandbox, network client, user-selected file, and JIT entitlements are present
- `get-task-allow`, `disable-library-validation`, and `allow-unsigned-executable-memory` are absent
- embedded provisioning profile exists and matches `io.confishare.mac`
- no LibreOffice binary is bundled
- `.pkg` is signed by Mac Installer Distribution
- `.pkg` payload contains the app and embedded profile

## 11. Evidence to record

For each test, record:

- macOS version and architecture
- App version and build number
- Tester and date
- Pass/fail
- Screenshot or screen recording for failures
- Relevant Console.app sandbox/Keychain/network errors
- Validation report file

Do not submit for review until every required item passes or the failure is explicitly accepted and documented.
