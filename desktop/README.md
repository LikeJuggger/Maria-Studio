# Maria Studio — Windows, browser, sync and updates

## Windows desktop

Use the generated Windows installer from a project release when available. It creates a Start-menu entry and a desktop shortcut. First run may need confirmation because this project has no Windows code-signing certificate yet.

From the source archive instead:

1. Extract the entire archive to a permanent directory, retaining the sibling `app` and `desktop` folders.
2. On Windows, install current Node.js LTS (Node 22.12+). Run `desktop\Launch-Windows.cmd` to install the Electron dependencies and start Maria Studio.
3. Run `desktop\Create-Desktop-Shortcut.cmd` once if you want a branded desktop shortcut.
4. In the Studio, open the ChatGPT workspace and log in on the official ChatGPT page. The personal ChatGPT session is persisted separately from the program's data.

If Electron cannot load the ChatGPT page or the authentication provider blocks embedded sign-in, use the app's browser fallback. The fallback uses your normal browser and its own existing session. Maria Studio never requests, stores or reads your ChatGPT password. ChatGPT usage follows the available subscription limits, and the local program does not automate extraction of conversations or responses.

## Phone / browser edition

Open `app/index.html` locally for a standalone workspace (browser support for file URLs varies). For normal phone use, serve the entire `app` folder over HTTPS. A PWA-capable browser can add a shortcut to the home screen. The browser edition opens ChatGPT separately. Local browser data is separate per browser/PC/device until exported/imported or synced from the hosted web edition.

## Optional private sync (no model API)

Node 22.12+ is sufficient; the sync server has no additional dependencies.

PowerShell example:

```powershell
Set-Location .\desktop
$env:MARIA_SYNC_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:MARIA_SYNC_TOKEN
node .\server.cjs
```

Open `http://127.0.0.1:8765` on the PC, or enter that server URL and the displayed token in the installed app's sync settings. Use the same token on your other device when connected to your HTTPS instance. The installed app supports HTTPS sync endpoints and HTTP only on localhost; a phone must use a network-accessible HTTPS endpoint, or explicit local LAN browser testing. The token is a password; keep it private and do not commit it to GitHub. Where supported, create a private deployment with HTTPS and authentication before exposing data beyond your computer. A local-only server is the default. For explicit LAN testing, set `MARIA_HOST=0.0.0.0` and access the PC's local IP from your phone. HTTP across a network is not suitable for sensitive data; use HTTPS or a trusted private tunnel.

Environment variables:

| Variable | Default |
|---|---|
| `MARIA_HOST` | `127.0.0.1` |
| `MARIA_PORT` | `8765` |
| `MARIA_SYNC_TOKEN` | Required; minimum 20 characters |
| `MARIA_STATE_FILE` | User's home directory, `.maria-workspace/state.json` |

The installed app's sync bridge validates the server URL, limits requests to GET/PUT at `/api/state`, rejects redirects, and never forwards ChatGPT credentials. The API serves local workspace data only. It does not access ChatGPT accounts. GET/PUT `/api/state` require a bearer token. GET returns an ETag; PUT accepts optional `If-Match` or `If-None-Match: *` to prevent overwrites.

## GitHub and program updates

Set a release repository such as `owner/maria-studio` in the program's settings. The desktop update checker reads the latest public GitHub release and compares its version to the installed application's version. A private repository is supported through the release page in your signed-in browser; the program does not take GitHub tokens. When a newer release exists, open its release page, verify the repository, download the Windows installer and launch it yourself. No installer is silently downloaded or executed by the app.

For automated release builds:

1. Copy `.github-template/release.yml` to `.github/workflows/release.yml` at the repository root.
2. Commit the source and `desktop/package-lock.json`. Do not include `node_modules`, `release`, user data, or sync tokens.
3. Create a tag matching `vX.Y.Z`. GitHub Actions will install NSIS, build the Windows installer, create/update the tagged GitHub Release and upload the installer. This only occurs when an authorized user pushes the tag to a repository with Actions enabled.

Build manually on Windows using Node.js LTS and NSIS 3.x installed (for example, `choco install nsis -y`):

```
cd desktop
npm ci
npm run test
npm run check
npm run build:win:cross
```

The custom installer uses the same per-user path, `%LOCALAPPDATA%\Programs\Maria Studio`, and the same uninstaller information for every release. The build outputs to `release/`. A version tag or explicit version bump must be made for updates to be detected.

## Verification

The JavaScript syntax checks and automated sync service/client tests pass (authentication required, read/write persistence, ETag conflicts, body validation, static content, path traversal defense, desktop URL validation). Electron runtime version 45.8.2 installed in the build environment. Normal native GUI launch in this environment stops at its restricted POSIX singleton socket. An isolated headless test with only the single-instance lock bypassed successfully confirmed renderer IPC, version reporting, ChatGPT state, and rejection of a non-ChatGPT URL. The real ChatGPT authentication flow, installed Windows runtime, and phone connectivity still require verification on target devices.
