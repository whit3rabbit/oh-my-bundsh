# Agent Browser (`browser-cdp`) — Technical Reference

The agent browser lets each live Agent session open, inspect, and operate web pages inside an isolated Chromium context under a dual-gate site and network policy. In `oh-my-bundsh`, it is enabled by default via the engine's `@deepseek-ai/dsh-browser-bundle` add-on with `localOnly: false` preset once on the `browser-cdp` row.

For a shorter user overview, see the upstream [`browser-cdp` README](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) and [`client-ui-browser-cdp` README](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/client-ui-browser-cdp/README.md).

> **This describes the engine after [dsh-bun PR 146](https://github.com/whit3rabbit/dsh-bun/pull/146), which no release has yet.** With the engine that is pinned here (`v0.4.1-alpha.1-bun1.5.0-privacy`), some of it is missing, such as **Re-detect**, **Test connection**, and finding Arc, Vivaldi, Chrome Beta or Flatpak browsers. Remove this note, and extend the lists in `packages/launcher/src/programs.ts`, when a release with it is pinned.

---

## 1. Architecture & Package Graph

```mermaid
flowchart LR
  subgraph Launcher["oh-my-bundsh launcher"]
    profile["profile.ts (presetEngine / setBrowser)"]
    programs["programs.ts (findInstalledBrowser)"]
  end

  subgraph Bundle["@deepseek-ai/dsh-browser-bundle"]
    bu["dsh-browser-use (provider slot)"]
    cdp["dsh-browser-cdp (Host runtime)"]
    ui_host["dsh-client-ui-browser-cdp (Host RPC)"]
  end

  subgraph Runtime["Browser & Security"]
    res["dsh-experimental-browser-use-runtime (SessionResources)"]
    proxy["address-proxy.ts (127.0.0.1 HTTP/CONNECT proxy)"]
    chrome["Chromium (pipe fd 3/4 or cdpEndpoint WS)"]
  end

  subgraph Client["Web UI Client"]
    panel["BrowserPanel + PageView"]
    settings["BrowserSettings + BrowserSettingsForm"]
    approval["SiteApproval card"]
  end

  profile --> Bundle
  programs -.->|CLI check| profile
  cdp --> bu
  cdp --> res
  cdp --> proxy
  cdp --> chrome
  proxy --> chrome
  ui_host --> cdp
  panel <-->|Typert Remote browserUi| ui_host
  panel <-->|WebSocket /api/browser.view| cdp
  settings <-->|configForms + browserUi.status/testEndpoint| ui_host
  approval <-->|userQuestions pending interaction| cdp
```

### Layer responsibilities

| Package / Layer | Role | Key Exports / Services |
| --- | --- | --- |
| `packages/launcher/src/profile.ts` | Enables `@deepseek-ai/dsh-browser-bundle` once per profile and presets `browser-cdp` `config.localOnly: false`. | `BROWSER`, `BROWSER_ROW`, `setBrowser`, `presetSetting`, `separateFlowList` |
| `packages/launcher/src/programs.ts` | Read-only Chromium discovery for `bundsh plugin enable browser`. Never launches or installs anything. | `findInstalledBrowser`, `browserProgramLines` |
| `@deepseek-ai/dsh-browser-use` | Shared slot ensuring only one browser provider is active at a time. | `ctx.browserUse.register('browser-cdp')` |
| `@deepseek-ai/dsh-experimental-browser-use-runtime` | Per-Agent lazy acquisition, operation serialization, exclusive lock enforcement (`BROWSER_LOCKED`), and teardown. | `SessionResources`, `BrowserSessionError` |
| `@deepseek-ai/dsh-browser-cdp` | Owns Chromium lifecycle, dual-gate site policy, loopback address proxy, CDP client, tab/page operations, 14 agent tools, and live-view WebSocket route. | `ctx.browserCdp` (`BuiltInBrowser`), `BrowserError`, `BrowserSessionError` |
| `@deepseek-ai/dsh-client-ui-browser-cdp` | Host Half (`BrowserUiController`) exposes `browserUi` Typert Remote methods and `follow()` stream; Client Half renders the sidebar panel, approval card, and Plugins settings page. | `ctx.browserUi`, `BrowserPanel`, `BrowserSettings`, `SiteApproval` |

---

## 2. Browser Discovery & Availability Lifecycle

### Discovery order (`src/executable.ts`)

When `executablePath` and `cdpEndpoint` are both empty, `findBrowser()` probes platform-specific locations and **never** searches the Session's working directory or relative `PATH` entries:

- **macOS (`darwin`)**: `/Applications` and `~/Applications` for `Google Chrome`, `Google Chrome Beta`, `Google Chrome Canary`, `Chromium`, `Microsoft Edge`, `Brave Browser`, `Vivaldi`, and `Arc` (`<App>.app/Contents/MacOS/<Binary>`).
- **Windows (`win32`)**: `%ProgramFiles%`, `%ProgramFiles(x86)%`, and `%LOCALAPPDATA%` (only absolute paths) for Chrome, Edge, Brave, and Chromium.
- **Linux / Unix**: `/usr/bin`, `/usr/local/bin`, `/snap/bin`, `/var/lib/flatpak/exports/bin`, `~/.local/share/flatpak/exports/bin`, and absolute `PATH` entries for `google-chrome-stable`, `google-chrome`, `chromium`, `chromium-browser`, `microsoft-edge-stable`, `microsoft-edge`, `brave-browser`, `brave`, `vivaldi-stable`, `vivaldi`, Flatpak reverse-DNS names (`com.google.Chrome`, `org.chromium.Chromium`, `com.brave.Browser`, `com.microsoft.Edge`), and `chromium-headless-shell`.

When `executablePath` is set:
- Only that path is checked (no fallback to auto-discovery).
- On macOS, a `.app` directory path (with or without trailing slash) resolves to `Contents/MacOS/<AppName>` and falls back to reading `<key>CFBundleExecutable</key>` from `Contents/Info.plist`.
- Whitespace around `executablePath` is trimmed by `Config`.

### What happens when no browser is found

1. `ctx.browserUse.register('browser-cdp')` still claims the browser-use provider slot so another provider cannot silently collide with it.
2. `sessions.available()` returns `false`, so the `browser-cdp-tools` sub-plugin is **not** mounted: the model receives **none** of the 14 `browser_*` tools and no browser system-prompt guidance. A warning is logged once.
3. `ctx.browserCdp` and `browserUi` remain mounted so the user can configure `executablePath` or `cdpEndpoint` in **Plugins › Browser › Settings**.
4. `browserCdp.status(false)` returns `{ available: false, mode: 'auto' | 'executable', error }` and `BrowserView.available` is `false`.
5. In the UI:
   - **Plugins › Browser › Settings** renders a status banner with the error and a **Re-detect** button.
   - The right-sidebar **Agent browser** empty state replaces the address prompt with a clear missing-browser message plus **Browser settings** and **Re-detect** buttons.
6. Clicking **Re-detect** calls `browserUi.status(true)`, which re-runs `update()` in `browser-cdp/src/index.ts` and mounts or unmounts the 14 tools immediately without restarting the process.
7. Changing `executablePath`, `headless`, or `cdpEndpoint` triggers `loader/volatile-update`, aborts all running browsers (`sessions.restart()`), and re-runs `update()`.
8. In the CLI, `bundsh plugin enable browser` calls `browserProgramLines()` in `packages/launcher/src/programs.ts` and prints whether a Chromium-based browser was found (or points to **Plugins › Browser › Settings**).

Note: when `executablePath` is explicitly set to a missing or broken path, `sessions.available()` still returns `true` (so the tools stay visible and report the exact failure when called), while `checkStatus()` reports `{ available: false, mode: 'executable', target, error }` so the Settings banner flags it immediately.

---

## 3. Transport Modes: Launch vs. Attach

### Launch mode (default — `src/launch.ts`, `src/cdp.ts`)

Launch mode requires **no** remote debugging setup in the user's regular browser.

- **Pipe transport (`--remote-debugging-pipe`)**: CDP traffic rides over inherited file descriptors `3` (commands to Chromium) and `4` (responses and events from Chromium), framed as UTF-8 JSON terminated by NUL (`\0`) bytes. No TCP debugging port is exposed to other local processes, and closing the parent process automatically closes the pipe and terminates Chromium.
- **Hardened framing**: `pipeTransport` caps buffered frames at `256 MiB` (`MAX_PIPE_MESSAGE_BYTES`). `CdpConnection.receive()` wraps `JSON.parse()` in `try/catch` and closes the connection cleanly on malformed frames, failing pending commands with `BROWSER_DISCONNECTED` instead of throwing an uncaught exception.
- **Environment & cwd isolation**: Spawned with `env: scrubbedParentEnv()`, `cwd: profile`, and `windowsHide: true`.
- **Startup stderr capture**: `stderr` is piped during startup (capped at `4 KiB`). On startup failure, the captured tail is included in `BROWSER_UNAVAILABLE`, and sandbox-related failures (`no-sandbox`, `user namespaces`, `SUID`) append a hint to set `disableChromiumSandbox: true`. After `Browser.getVersion` succeeds, the listener detaches and `stderr` is drained via `resume()` so the pipe never stalls Chromium.
- **Key launch flags (`FIXED_FLAGS`)**:
  - `--proxy-bypass-list=<-loopback>`: forces even loopback requests through the harness address proxy.
  - `--webrtc-ip-handling-policy=disable_non_proxied_udp` & `--disable-quic`: prevents UDP/QUIC from bypassing the HTTP proxy.
  - `--disable-features=HttpsUpgrades,HttpsFirstBalancedMode,...`: stops Chromium from silently upgrading an explicitly allowed `http://` origin to `https://`, and disables vendor background features (Translate, OptimizationHints, AutofillServerCommunication, MediaRouter, etc.).
  - `--disable-back-forward-cache`: ensures restored history entries fire load events cleanly.
  - `Preferences` writes `{ net: { network_prediction_options: 2 } }` to disable prefetching and prerendering.
- **Ephemeral profiles & crash sweeping**: Each launched browser uses `$DSH_HOME/browser/ephemeral-<pid>-<timeOrigin>-<random>`. Including `Math.trunc(performance.timeOrigin)` distinguishes reused PIDs across container restarts. `sweepProfiles()` removes stale directories whose owner PID is gone or started at a different time. On close, `Browser.close` is sent with `shutdownGraceMs`, followed by `SIGKILL` and recursive removal (`maxRetries: 10, retryDelay: 100`).

### Attach mode (`cdpEndpoint` — `src/attach.ts`)

Attach mode connects to an already-running Chromium browser on the same machine instead of spawning one.

- **Strict endpoint validation (`isValidLocalEndpoint`)**:
  - Only unencrypted `http://` or `ws://` targeting `localhost`, `127.x.x.x`, or `[::1]` is allowed (the protocol has no authentication, and a remote browser could not reach the local address proxy).
  - Validates with `URL.canParse()` and `node:net.isIP()` (rejects invalid octets such as `127.999.0.1`, ports above `65535`, embedded credentials, and bare `ws://127.0.0.1:9222` without a `/devtools/browser/...` path).
- **SSRF-safe discovery**: For `http://` endpoints, `debuggerInfo()` queries `/json/version` via `node:http.get` (bypassing `HTTP_PROXY` environment variables), caps the response at `64 KiB`, and constructs `ws://${endpoint.host}${new URL(webSocketDebuggerUrl).pathname}`—only the path is taken from the browser's response.
- **Isolated `BrowserContext`**: Calls `Target.createBrowserContext({ disposeOnDetach: true, proxyServer: 'http://127.0.0.1:<proxyPort>', proxyBypassList: '<-loopback>' })`. The agent never sees the user's open tabs, cookies, or sign-ins. Closing calls `Target.disposeBrowserContext` and closes the WebSocket—never `Browser.close`.
- **Exclusive ownership (`exclusive: true`)**: Only one live Session can attach to a configured `cdpEndpoint` at a time. A second Session receives `BrowserSessionError(..., 'BROWSER_LOCKED')`, which `BrowserUiController` surfaces as `browserUi/failed` with `reason: 'BROWSER_LOCKED'`. Users can release the lock from the sidebar **Stop browser** button without closing the conversation.
- **Probe without locking (`probeBrowserEndpoint`)**: **Test connection** in Settings validates the endpoint, calls `/json/version` (or `Browser.getVersion` over `ws://`), and disconnects immediately without creating a `BrowserContext` or tabs.
- **Why Chrome 136+ requires `--user-data-dir`**: Starting with Chrome 136, `--remote-debugging-port` is ignored on the default user profile as a security restriction. Launch a dedicated profile:
  - **macOS**:
    ```sh
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --remote-debugging-port=9222 \
      --user-data-dir=/tmp/agent-chrome \
      --webrtc-ip-handling-policy=disable_non_proxied_udp \
      --disable-features=HttpsUpgrades,HttpsFirstBalancedMode
    ```
  - **Linux**:
    ```sh
    chromium \
      --remote-debugging-port=9222 \
      --user-data-dir=/tmp/agent-chrome \
      --webrtc-ip-handling-policy=disable_non_proxied_udp \
      --disable-features=HttpsUpgrades,HttpsFirstBalancedMode
    ```
  - **Windows**:
    ```bat
    "%ProgramFiles%\Google\Chrome\Application\chrome.exe" ^
      --remote-debugging-port=9222 ^
      --user-data-dir=%TEMP%\agent-chrome ^
      --webrtc-ip-handling-policy=disable_non_proxied_udp ^
      --disable-features=HttpsUpgrades,HttpsFirstBalancedMode
    ```
  - Without `--webrtc-ip-handling-policy=disable_non_proxied_udp`, WebRTC UDP traffic can bypass the address proxy.
  - Without `--disable-features=HttpsUpgrades,HttpsFirstBalancedMode`, Chrome may upgrade `http://` URLs to `https://` and trigger extra approval prompts.
- **Note on Chrome 144+ `chrome://inspect/#remote-debugging`**: Chrome's built-in toggle writes `DevToolsActivePort` and prompts per connection rather than exposing a fixed `/json/version` HTTP port; attach mode currently targets fixed `--remote-debugging-port` endpoints.
- **Caveat on user tabs in attach mode**: `Target.setAutoAttach` cannot filter by `browserContextId`, so tabs the user opens in their own profile on the attached browser are briefly paused, immediately resumed (`Runtime.runIfWaitingForDebugger`), and detached by `adopt()`.

---

## 4. Dual-Gate Security Model

Every navigation and network connection passes through two independent enforcement layers backed by a per-Agent `SitePolicy` (`src/policy.ts`).

### Gate 1 — Document Navigation Gate (`src/tabs.ts`)

1. Every newly attached target starts paused (`waitForDebuggerOnStart: true`).
2. `Fetch.enable({ patterns: [{ resourceType: 'Document', requestStage: 'Request' }] })` is installed **before** `Runtime.runIfWaitingForDebugger`.
3. `gate()` inspects every main-frame document request (navigations, redirects, links, scripts, popups). Disallowed requests receive `Fetch.failRequest({ errorReason: 'Aborted' })` so the current page is kept intact and `tab.refused` records `{ url, code, message }`. Subframes are continued here and enforced by Gate 2.
4. `judgeArrival()` re-checks URLs on `Page.frameNavigated` in case a prefetched/cached document commits without firing a request, navigating disallowed pages back to `about:blank`.
5. **Provenance tracking (`startedByPublicPage`)**: Redirects inherit the origin of the redirecting URL (`!isLocalPage(redirectedFrom)`). Only an exact match to `tab.callerUrl` (ignoring `#fragment`) counts as caller-initiated; a page on a public site cannot piggyback on `allowLoopbackWithoutPrompt` to navigate to local services.

### Gate 2 — Loopback Address Proxy (`src/address-proxy.ts`)

CDP `Fetch` interception does not cover WebSockets or raw IP connections. Each running browser therefore gets its own `127.0.0.1:0` HTTP/`CONNECT` proxy:

1. **Pre-DNS check (`checkName`)**: Refuses disallowed names **before** calling DNS lookup so a blocked domain cannot exfiltrate data via DNS queries.
2. **Literal loopback resolution**: `localhost` and `*.localhost` resolve directly to `['127.0.0.1', '::1']` (RFC 6761) without querying the system resolver.
3. **DNS-rebinding defense & Happy Eyeballs (`dial`)**: Resolves all addresses once, runs `checkAddress(host, port, addresses, fromThisComputer)` on **every** returned IP, and dials only the checked IP list directly (RFC 8305 staggered connect every `250 ms`).
4. **Local-service initiator check (`startedHere`)**: For HTTP requests and `CONNECT` tunnels targeting local addresses that were only opened automatically (`automatic`), the proxy inspects `Sec-Fetch-Site` (`none`, `same-origin`, `same-site`), `Origin`, and `Referer` so cross-site pages cannot reach local dev servers that merely opened without prompting. For `CONNECT` tunnels to such endpoints, the proxy answers `200 Connection Established`, peeks the initial handshake headers (up to `64 KiB`), and aborts the tunnel if the initiator is not local.
5. **Outbound proxy support**: Public destinations respect `proxyRouteFor(url)` from `@deepseek-ai/dsh-http-proxy`. When an outbound proxy resolves names that the local resolver cannot, `addresses` is empty and `isPrivateName()` classifies bare labels and private suffixes (`.local`, `.localdomain`, `.lan`, `.home`, `.internal`, `.intranet`, `.private`, `.corp`, `.home.arpa`) as local.

### Harness Self-Protection (`controlPorts`, `harnessHosts`)

`SitePolicy.isOwn()` always rejects (even if listed in `allowedOrigins` or granted for the Session):
- The harness's `webServer.port` on loopback or any IP from `os.networkInterfaces()` (matched via `net.BlockList`, covering IPv4-mapped IPv6 such as `::ffff:127.0.0.1`).
- The optional Inspector's unauthenticated debugging port.
- The attached `cdpEndpoint` port.
- Any entry in `webStartup.trustedHosts`, `webStartup.publicUrl`, and `config.harnessHosts`. `Config` preserves scheme and explicit port in `harnessHosts` so `192.168.1.9:8080` or `http://127.0.0.1:3080` blocks only that port rather than every port on the host.

### SitePolicy State & Approval Flow (`src/access.ts`)

| Set / Flag | Meaning |
| --- | --- |
| `sessionOrigins` | Origins approved for this Agent session. |
| `refusedOrigins` | Origins denied for this Session; agent cannot re-ask (user can still open via sidebar `byUser: true`). |
| `endpoints` | Local `host:port` pairs (all loopback aliases collapse to `loopback:<port>`) explicitly approved by the user. Once approved, **any** page in that browser can connect to it. |
| `automatic` | Loopback `host:port` pairs opened via `allowLoopbackWithoutPrompt`. Only pages from this computer may connect to them. |
| `names` | Allowed hostnames not yet confirmed as public vs. local. |
| `publicOpen` | Flips to `true` once a hostname in `names` (not in `endpoints`) resolves to public IPs; allows subresource loads from any public address for the Session. |
| `outsideOpen` | Flips to `true` once any non-loopback connection is permitted; restricts automatic loopback access to requests where Chromium sends verifiable initiator headers (`http://localhost`, `127.x.x.x`, `[::1]`). |

**Deferred DNS in `requestSiteAccess()`**: If a name has not been looked up yet (`unseen`), the user is asked **before** DNS lookup runs. After approval, the name is resolved; if the DNS outcome disagrees with `isPrivateName()` (e.g., an ordinary domain resolves to a private IP), the user is asked a second time with the actual local IP addresses shown (and lasting `Always allow` is suppressed for local-resolving names because saved origins do not record local consent). `Always allow` / `Always deny` persist via `settings.mutate()` with optimistic concurrency (up to 3 retries on `SettingsConflictError`).

---

## 5. Tabs, Pages, Tools & Coordinates

- **Tab lifecycle (`src/tabs.ts`)**: In launch mode, Chromium's initial `about:blank` page is kept as an unlisted `anchor` so closing the last user-facing tab does not exit the browser. Each tab created with `Target.createTarget` opens with `newWindow: true` so background tabs do not throttle rendering. Downloads are denied via `Browser.setDownloadBehavior({ behavior: 'deny', eventsEnabled: true })`; `Browser.downloadWillBegin` / `Page.downloadWillBegin` and main-document `Network.loadingFailed` wake `move()` immediately instead of waiting for `navigationTimeoutMs`.
- **Accessibility & `RefTable` (`src/page.ts`)**: `browser_read_page` walks `Accessibility.getFullAXTree` using an explicit stack (safe against deeply nested DOMs). Interactive/element refs (`e1`, `e2`, ...) map to `backendDOMNodeId` inside a per-document `RefTable` keyed by `tab.loaderId`. Numbers are never reused, so a stale ref fails with `REF_STALE` rather than targeting a different element.
- **Coordinate scaling (`ShownImage` & `beforeBatch`)**: `browser_computer` scales `[x, y]` from the dimensions of the last screenshot sent to the model (`ShownImage`) back to CSS pixels of `tab.viewport`. If `tab.viewport` changed since that screenshot, coordinate actions fail with `COORDINATE_OUT_OF_BOUNDS`. Inside `browser_batch`, `beforeBatch` snapshots the pre-batch screenshot map so every step in the batch refers to the same image the model saw before issuing the batch.
- **Forms & uploads (`src/page.ts`, `src/uploads.ts`)**: `browser_form_input` uses native prototype value setters (compatible with React/controlled inputs), verifies checkbox/radio state after click, and observes form `submit` events on `requestSubmit()`. `browser_file_upload` validates regular files strictly inside the Session's workspace root (following symlinks via `fs.resolve` + `fs.contains`), copies them to private `0600` files in `UploadCopies`, and deletes them when the browser closes.
- **JavaScript & batches**: `browser_javascript` executes with `replMode: true`, `awaitPromise: true`, and `timeout: timeoutMs` (command deadline `timeoutMs + 1_000`). If the last expression is a promise or object handle, it settles/serializes via `Runtime.awaitPromise` or `Runtime.callFunctionOn` and releases the handle in `finally`. `browser_batch` runs up to 20 sub-tool calls sequentially, sharing `config.maxOutputChars` across the batch and preserving completed step results if a later step throws a `HarnessError`.

---

## 6. Live View Screencast & Human Takeover

- **Streaming (`src/live-view.ts`, `src/view-route.ts`)**: `GET/Upgrade /api/browser.view?session=<id>&tab=<tabId>` requires `auth: 'required'` and `peer.principal.kind === 'owner'`. One `Screencast` instance per `Tab` fans out JPEG frames from `Page.startScreencast`. Chromium emits the next frame only after `Page.screencastFrameAck`, which fires when any viewer sends `{ type: 'ready' }` or leaves; slower viewers skip straight to the latest buffered frame. If a newly navigated page emits no frame, `request()` retries with capped exponential backoff (`[250, 500, 1_000, 2_000, 4_000]` ms) and stops instead of looping indefinitely.
- **Client transport (`page-connection.ts`, `source.ts`)**: `createBrowserSource` shares one `browserUi.follow()` stream per Session and invokes `onIdle` when the last subscriber leaves so `faces` evicts closed sessions. `PageView` renders frames onto a `<canvas>` and drops mouse events when the canvas bounding rect has zero width or height.
- **Input & shortcuts (`PageView.tsx`, `input.ts`, `keys.ts`)**: A hidden `<textarea>` captures IME composition and paste events (`Input.insertText`). `Cmd/Ctrl+R` reloads the agent's tab instead of reloading the entire application window; `Cmd/Ctrl+A`, `Cmd/Ctrl+Z`, and `Cmd/Ctrl+Y` are prevented on the host page and forwarded with macOS `editingCommands` (`selectAll`, `undo`, `redo`).

---

## 7. `oh-my-bundsh` Integration & Docker

- **Default profile overrides (`packages/launcher/src/profile.ts`)**: On the first start of a profile containing `@bundsh/bundle`, `presetEngine()` writes `localOnly: false` to `browser-cdp` in `profiles/bundsh/cordis.patch.yml` (expanding any single-line flow YAML list first and checking parsed entry IDs so comments or `ui-browser-cdp` never suppress it) and adds `@deepseek-ai/dsh-browser-bundle` to `dsh.profile.bundles`. After that, `bundsh.browser: true` prevents re-applying the default.
- **CLI switching (`packages/launcher/src/plugins.ts`)**: `bundsh plugin enable browser` / `disable browser` edits `dsh.profile.bundles` directly and verifies the composed config via `dsh --dump-config`. Enabling prints whether an installed Chromium-based browser was found.
- **Docker images (`docker/Dockerfile`)**:
  - `latest` (`slim`) removes `/usr/local/bin/chromium` when `/usr/bin/chromium-headless-shell` is absent so `browser-cdp` sees no browser and exposes no unusable tools.
  - `latest-browser` ships Chromium with a wrapper script adding `--no-sandbox` (rather than patching `cordis.patch.yml`, which would replace the user's entire `browser-cdp` `config` block).

---

## 8. Configuration Reference

| Field | Type / Default | Live? | Notes |
| --- | --- | --- | --- |
| `executablePath` | `string`, `""` | Closes open browsers | Absolute path (or `.app` on macOS). Trimmed. |
| `headless` | `boolean`, `true` | Closes open browsers | `false` opens a separate OS window per tab. Ignored when `cdpEndpoint` is set. |
| `cdpEndpoint` | `string`, `""` | Closes open browsers | Local `http://` or `ws://<host>:<port>/devtools/browser/...` address. |
| `disableChromiumSandbox` | `boolean`, `false` | Restart | Adds `--no-sandbox`. Only for isolated containers/restricted Linux hosts. |
| `localOnly` | `boolean`, `true` (`false` in `oh-my-bundsh` default profile) | Immediate | Refuses all non-loopback sites. |
| `allowLoopbackWithoutPrompt` | `boolean`, `true` | Immediate | Opens loopback sites without prompting (only for non-public initiators). |
| `allowedOrigins` | `string[]`, `[]` | Immediate | Complete `http(s)` origins allowed without prompting. |
| `blockedOrigins` | `string[]`, `[]` | Immediate | Origins, hostnames, bare IPs (including IPv6), or `*.example.com` patterns. Wins over grants. |
| `openWrittenPages` | `boolean`, `false` | Immediate | Opens newly written `.html`, `.htm`, `.svg`, or `.md` files in the sidebar. |
| `harnessHosts` | `string[]`, `[]` | Restart | Extra hosts/origins/host:port entries blocked as the harness itself. Preserves scheme and port. |
| `viewportWidth` / `viewportHeight` | `1280` / `800` | Restart | Initial tab viewport (`1..3840` × `1..2160`). |
| `maxTabs` | `8` (max `50`) | Restart | Includes popups. |
| `navigationTimeoutMs` | `30_000` | Restart | Max wait per navigation. |
| `operationTimeoutMs` | `30_000` | Restart | Deadline for CDP commands, launch, attach, probe, and proxy connect. |
| `shutdownGraceMs` | `5_000` | Restart | Time allowed after `Browser.close` before `SIGKILL`. |
| `approvalTimeoutMs` | `300_000` | Restart | How long `browser_request_access` waits for a user answer. |
| `maxConsoleEntries` / `maxNetworkEntries` | `500` (max `10_000`) | Restart | Ring buffer size per tab. |
| `maxOutputChars` | `30_000` (max `1_000_000`) | Restart | Output cap per tool call / batch. |
| `maxUploadBytes` | `52_428_800` (50 MiB) | Restart | Total bytes per `browser_file_upload` call. |
| `screencastQuality` | `70` (`1..100`) | Restart | JPEG quality for `/api/browser.view`. |

---

## 9. Error Codes & Troubleshooting

| Code | Meaning | Action / Fix |
| --- | --- | --- |
| `BROWSER_UNAVAILABLE` | No browser found, invalid `executablePath`, launch exited early (stderr included), or `cdpEndpoint` unreachable. | Install Chrome/Edge/Brave/Chromium, fix path, or check `--remote-debugging-port` + `--user-data-dir` (or `disableChromiumSandbox: true` in containers). |
| `BROWSER_LOCKED` | Another live Session holds the exclusive `cdpEndpoint` lock (`BrowserSessionError`). | Click **Stop browser** in the other Session's browser panel or close that Session. |
| `BROWSER_DISCONNECTED` | Browser exited, crashed, malformed CDP JSON arrived, or engine settings changed. | Next call starts a new browser (previous tabs are gone). |
| `LOCAL_ONLY_BLOCKED` | `localOnly` is on and destination is non-loopback. | Turn off **Local only** in **Plugins › Browser › Settings**. |
| `NEEDS_REQUEST_ACCESS` | Site is neither allowed nor blocked yet. | Call `browser_request_access` (or click **Ask to open** in the sidebar notice). |
| `ACCESS_DENIED` | User refused the site, question timed out, or caller is delegated/headless. | User must open the site in the sidebar or add it to **Allowed sites**. |
| `ORIGIN_BLOCKED` | Matches `blockedOrigins`. | Remove entry from **Blocked sites** if intentional. |
| `DSH_ORIGIN_BLOCKED` | Matches harness port, Inspector port, `cdpEndpoint` port, or `harnessHosts`. | Cannot be bypassed. |
| `NOT_A_URL` / `CREDENTIALS_FORBIDDEN` | Non-HTTP(S) URL, overlong (>16 KiB), or embedded `user:pass@`. | Use a plain `http://` or `https://` URL. |
| `TAB_GONE` | Tab ID is closed or browser is not running. | List tabs or open a new one. |
| `NAVIGATION_FAILED` | Load error, blocked download, or missing history entry. | Check URL, server availability, and console/network output. |
| `REF_STALE` | Element handle belonged to a previous document or detached node. | Re-read the page with `browser_read_page` / `browser_find`. |
| `COORDINATE_OUT_OF_BOUNDS` | Point outside viewport or viewport changed since last screenshot. | Take a new screenshot before clicking by coordinates. |
| `CDP_TIMEOUT` | Command or navigation exceeded deadline. | Retry or inspect whether the page/dialog blocked loading. |
| `CDP_FAILED` | Chromium rejected the command, tab limit hit, or invalid key/field. | Check message details and open tab count. |
| `JS_EVAL_FAILED` | Page script threw or could not serialize to JSON. | Inspect script return value and exception text. |
| `FILE_UPLOAD_DENIED` | Path missing, non-regular file, outside workspace (after symlinks), or exceeds `maxUploadBytes`. | Upload a regular file inside the Session workspace. |
| `IMAGES_UNSUPPORTED` | Active model metadata does not advertise `inputModalities: ['image']`. | Use `browser_read_page` / `browser_get_page_text` or switch to a vision-capable model. |
