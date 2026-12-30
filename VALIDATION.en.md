# DSH BrowserWorkbench Validation Report

[简体中文](./VALIDATION.md) | English Version

This document records the objectives, procedures, and empirical results of validation runs conducted for DSH BrowserWorkbench Release Candidates.

> October 2026 update: the default registration mode is now `global`, and `providerMode: auto` launches a dedicated persistent Chromium per session on the first browser tool call. Notes below such as "managed launch is not exposed on the tool surface", "the provider only accepts `external-cdp`", and "no background browser spawning" describe the code state at the time of that run and no longer apply.

> 2026-10-26 update: the client panel is now a single live view, human takeover has been removed in favor of pure screencast observation, composer binding controls are gone, and settings-page three-way binding was added; tools stand at 29 and unit tests stand at 173. Conclusions in sections 2, 7, and 8 that depend on the nine views, the controller menu, or composer controls are superseded and annotated in section 9.

> 2026-12 fix round: fixed the audit findings around diagnostic Compare windows, artifact output, Provider switch failures, IPv6/redirect policy, redaction, approval/subagent policy, extension install/popup, theme tokens, live input/viewport, and multi-panel control. The authoritative unit-test count is now 202; historical 171/173/178 counts describe their own runs. The isolated sandbox Profile and real-Chromium `verify:tools` were re-run; results are recorded at the end.

Release candidate states are formally anchored by external candidate identity descriptors and tarball digests.

## Target Object

```text
package: dsh-browser-workbench
version: 1.0.0-rc11
DSH compatibility target: 0.4.0-rc.1
0.4.0-rc.1 validation: strict typecheck, 202 unit tests, production build, DSH Desktop load and right-sidebar panel activation, read-only browser tool calls
Node.js: 24.22.3
package manager: pnpm 11.28.5
```

RC11 declares both `engines.dsh` and its direct DSH peers as `^0.4.0-rc.1`, Cordis as `~4.3.0`, Schemastery as `~3.21.0`, and requires Node `^24.22.3 || >=26.13.1`. The old `0.3.0-rc.5` and earlier compatibility range is no longer declared.

This round reviews the `v0.4.0-alpha.1` / `alpha.2` / `alpha.3` upgrade guides for the delta from DSH `0.3.0-rc.5` to `0.4.0-rc.1` and applies two source migrations: the LLM type-map declaration moves to `@deepseek-ai/dsh-llm/types`, and the client associated service key becomes `uiSession:sessionStatus`. The plugin does not use the other changed surfaces covered by the guides (timer, Forge, PTC, Workspace, session search, Jobs, event options, or chat-transcript width variables). Dependencies move to DSH `0.4.0-rc.1`, Cordis `4.3.0`, Cordis plugins `1.3.0`, and Schemastery `3.21.0`.

On DSH `0.4.0-rc.1` / Windows / Node 24.22.3, strict typecheck reports 0 errors, all 202 unit tests pass, the production Host/Client build succeeds, and the hot-loaded Host and Client registrations are active on Desktop. The real-Chromium `verify:*` suite and isolated-Profile regressions were not re-run in this round; the earlier `0.3.0-rc.5` record remains in section 19, and this round is recorded in section 20.

## 1. 29 Browser Tools Integration

**Objective**: Ensure all 29 Agent browser tools operate end-to-end against real Chromium instances rather than mocking layers or unit stubs.

**Scope**: Tab management, navigation, observation, interactions, upload/download, console capture, network interception, debugger stepping, Source Map resolution, performance profiling, emulation, provider orchestration, extensions, and forensic diagnostics.

**Result**:

```text
toolCount: 30
navigation: pass
panel: pass
splitView: pass
persistentContext: pass
extensions: pass
debugger: pass
diagnose: pass
networkControl: pass
profile: pass
```

## 2. 9-View Native DSH Workbench

> 2026-10-26 note: this section records the nine-view panel as it existed before 2026-10-24. That shape is superseded — the panel now hosts the live view only — and the text is kept as a record of that run; superseded items are listed in section 9.

**Objective**: Confirm that BrowserWorkbench provides 9 workspace views within the official DSH right sidebar architecture while correctly managing pane lifecycles.

### RC2 Live Web Acceptance Results

**Environment**: Isolated `DSH_HOME`, port `31880`, DSH `0.1.5-rc.2`, current BrowserWorkbench build, and real third-party browser plugin loaded into the same profile.

**Procedure**: Conducted live end-to-end session testing across two formal Sessions. Session A selected BrowserWorkbench, navigated across the 9 views, and released resources; Session B independently chose third-party tools. Both were tested across an isolated DSH restart.

**Findings**:
- Unselected formal Sessions conceal browser tools until explicit provider choice.
- Selecting BrowserWorkbench locks the session and exposes all 9 views and arbitrated tools.
- Releasing BrowserWorkbench runtime frees memory without unlocking the Session.
- Sibling Sessions choose alternative browser plugins without interference.
- Restarts restore respective choices intact with schema v2 persistence (`generation=1`).

## 3. Session Controller Coexistence

**Objective**: Confirm BrowserWorkbench arbitrates browser toolsets on an Agent Session granularity within shared profiles without modifying third-party plugin binaries, configs, or processes.

**Unit & Integration Suites**:
- `tests/browser-controller.ts`: PASS (pre-selection masking, locking, release preservation, restart resumption, schema v1->v2 migration, rollback on persistence errors).
- `tests/session-controller-integration.mjs`: PASS (live DSH Agent Scope isolation, toolset expansion 0 -> 30, identical name shadowing, unique tool restriction).

```text
globalBrowserToolCount: 3
unselectedBrowserToolCount: 0
activeBrowserToolCount: 30
BrowserWorkbenchSelectionLocked: true
otherBrowserSelectionLocked: true
releasePreservedSelection: true
sameNameShadowed: true
uniqueThirdPartyRestricted: true
BrowserWorkbenchPersistedGeneration: 1
otherBrowserPersistedGeneration: 1
runtimeRemoved: true
```

## 4. State & Session Isolation

**Objective**: Verify that shared persistent context and session-level isolation invariants coexist without cross-session contamination.

**Shared Items**:
- Cookies, LocalStorage, IndexedDB, Cache Storage, Service Workers, Permissions.

**Isolated Items**:
- Pages, views, tab history, popups, viewport focus, CDP sessions, Network journals, screencasts, and artifacts.

## 5. Build & Package Determinism

**Objective**: Guarantee that output binaries are deterministic and tarball contents match the audited worktree.

**RC8 Artifacts**:
- `lib/client.js`
- `lib/client.js.map`
- `lib/index.mjs`
- `lib/index.d.mts`

Package gates verify that all 20 manifest files match repository bytes identically without spurious path leaks (`node scripts/check-public-package.mjs`).

## 6. Cleanup Verification

**Objective**: Ensure full lifecycle deallocation upon process exit.

```text
portClosed: true
externalCdpClosed: true
runtimeRemoved: true
```

## 7. Local Isolation Sandbox & Real UI Replay (2026-10-24)

> Recorded verification performed **without touching the desktop profile**: a separate process with its own `DSH_HOME`, seven layers, and the seven real defects this round exposed.

### 7.1 Why a separate process

Host-side plugins load in the same process as the harness: a plugin that throws inside `apply()` takes the whole instance down and kills every running session. Uninstalling afterwards is therefore not a safety boundary — **a separate process with a separate `DSH_HOME`** is.

| Approach | Isolation | Verdict |
| --- | --- | --- |
| Install into the desktop profile (58186) | none | rejected: a crash hits the instance in use |
| Second profile sharing one `DSH_HOME` | partial | rejected: shared sessions/storages, concurrent writers |
| Separate `DSH_HOME` + separate port | full | adopted: `.sandbox/home`, profile `verify`, `:31880` |

The sandbox mounts the working tree through `link:`, so a rebuild plus restart re-tests the current sources.

### 7.2 Seven layers

| Layer | Entry | Coverage | Result |
| --- | --- | --- | --- |
| Static gates | `npm run typecheck` / `npm test` / `npm run build` | types, 171 unit tests, `lib/index.mjs` + `lib/client.js` + sourcemap | 0 errors / 171 passed / clean build |
| Runtime | `npm run verify:tools` | 145 assertions over all 30 `browser_*` tools, including negative paths | 145/145 passed |
| Instance | `npm run verify:instance` | client bundle loaded in the sandbox instance, composer control, authenticated RPC round trip, clean console, screenshot | 10/10 passed |
| Real UI panel | `npm run verify:panel` | send a message to reach a formal session, activate through the controller menu, then 9 panel views + Provider connect + live frames/adaptive sizing + in-panel human takeover with real mouse and keyboard input | 33/33 passed |
| Extensions | `npm run verify:extensions` | install a local MV3 directory, registry persistence, disable/enable/uninstall, popup error paths, reject MV2 and broken manifests, `apply` keeps an external binding | 19/19 passed |
| Managed launch + proxy/HTTPS | `npm run verify:managed` | protected `persistentContext` / `launchSharedPersistentContext`: `executablePath`, headless, custom/direct/system proxy, plain HTTP forwarding, HTTPS `CONNECT`, proxy Basic auth with the 407 challenge, shared-context reuse and foreign-page eviction, offline install with digest/timeout/HTTPS guards | 16/16 passed |
| Config + RPC/persistence | `npm run verify:config` / `npm run verify:rpc` / `npm run verify:persist` | 13 config options against real runtime behaviour; 16 checks on the `/api/browser-tools` boundary and controller-selection persistence across a reload; `--phase=prepare` + Host restart + `--phase=verify` | 13/13 · 16/16 · 7/7 + 5/5 passed |

The runtime layer drives real Chrome (`Chrome/155.0.8059.85`) over `external-cdp` against the local fixture site from `scripts/verify/fixtures.mjs`, and writes JSON + Markdown reports to `.sandbox/reports/`.

### 7.3 Defects found and fixed

1. **Composer slot crash (React #185)** — two causes compounded: `snapshot()` in `src/client/panel-controller.ts` returned a fresh object literal on every call, so `useSyncExternalStore` saw a changed snapshot forever; and `src/client/hooks/usePanelSync.ts` passed inline arrow functions, so every render produced new `subscribe`/`getSnapshot` identities and re-subscribed; on top of that `panel-controller.subscribe()` notified its listener synchronously during subscription. Subscribe → notify → render → resubscribe looped without bound, the `conversation.input.right` slot rendered a `data-slot-error` node under SlotBoundary, the composer control vanished, and the console showed `Minified React error #185` (Maximum update depth exceeded) with the stack pointing at `dsh-browser-workbench/client.js`, while the RPC still answered 200. Fixed with a frozen `closedSnapshot` while unmounted, one cached snapshot per session, `useCallback`-stable `subscribe`/`getSnapshot` callbacks, and a `subscribe()` that no longer notifies synchronously. Two unit tests lock both invariants in.
2. **`browser_navigate_back` always timed out on bfcache restores** — `page.goBack({waitUntil:'domcontentloaded'})` waited the full 30 s even though the history restore had already completed. Fixed with `awaitBackNavigation()`, which polls the URL in parallel and only reports a timeout when the URL did not move: the same case dropped from 30031 ms to 122 ms.
3. **`browser_provider disconnect` threw after a successful teardown** — the branch cleared views and marked the provider disconnected, then `restoreTabs()` called `createPage()` and failed with `BROWSER_NOT_CONNECTED`. Fixed by tearing down only and clearing `activeViewId` / split-view state.
4. **Provider endpoint input had no accessible name** — `ProviderView` wrapped the text in a `<label>` but left the `input` without `aria-label`, and the plugin's `query field=refs` derives names from `aria-label || title || textContent`, so a bare input could not produce a ref (screen readers were affected the same way). Fixed by adding `aria-label="远程调试地址"` (remote debugging address).
5. **Delegated subagents could still drive the browser** — with `subagentInteractive=false`, the deny branch in `src/application/security-policy.ts` matched only some interactive tools, so `navigate`, `navigate_back`, `handle_dialog`, `hover`, `scroll`, and `tabs(new)` slipped through: the documented "a delegated session cannot operate the browser" simply was not true. Fixed by folding navigation mutations, pointer interactions, and tab navigation into the same deny condition, and `tests/application/security-policy.test.mjs` now covers 8 cases over 17 tool definitions.
6. **Installing an extension from a local directory always failed** — the install branch handed the directory path to `chromeWebStoreExtensionId()`, which only accepts a Chrome Web Store URL or a 32-character ID, so every local-directory install threw `extension input must be a Chrome Web Store URL or a 32-character extension ID` — even though a local directory is the documented workflow. Fixed by adding `unpackedExtensionId()` (Chrome's own rule: SHA-256 of the absolute path, first 16 bytes mapped to `a`–`p`, lowercased first on Windows) and `extensionIdForKey()`; the branch now reads `manifest.json`, requires Manifest V3, validates name/version, derives the ID from `manifest.key` or the directory, and resolves `action.default_popup`.
7. **`browser_extensions apply` tore down the user's own browser connection** — the restart flow ("tear down → rebind the provider → restore tabs") does not hold for an external CDP binding: the plugin cannot restart the user's Chrome, so after the teardown `bindContext` threw `Target page, context or browser has been closed` and the session became unusable. Fixed by returning early for `providerBinding.kind === 'external-cdp'` in `restartPersistentSession()`, reloading the extension registry from disk and keeping the pending-restart marker.

### 7.4 Environment limits (not defects)

- `browser_live_view adaptive` cannot report an available size at the runtime layer with no panel open, so it returns recoverable `ADAPTIVE_SIZE_UNAVAILABLE`; with the panel actually open the real UI applies adaptive sizing, which `verify:panel` asserts.
- A sandbox `DSH_HOME` has no model credentials by default and stays on the temporary blank session, so the `sidebar.right.pane.tab` panel body cannot be expanded. This round copied the local `.dsh/.credentials.yaml` into `.sandbox/home` (that isolated home only, removable afterwards), sent one message to reach a formal session, and then drove all 9 panel views plus Provider connect, live frames, and adaptive sizing.
- `browser_profile artifact_read` refuses a 14 MB heap snapshot, so the case reads the smallest artifact instead.
- Screenshotting the DSH page itself while the panel streams live frames can occasionally hit Playwright's 30 s screenshot budget, so `verify:panel` retries once and downgrades to SKIP rather than failing a functional check; no functional assertion depends on the screenshots.
- **Managed launch is not exposed on the tool surface**: the provider only accepts `external-cdp` (the panel itself says it will not download or host a new browser), and `providerBinding` is only ever written as `disconnected` or `external-cdp`. `verify:managed` therefore calls the runtime's protected `persistentContext()` / `launchSharedPersistentContext()` directly and drives real browsers through them (16 checks); "a tool-surface user cannot reach it" is a product decision, not a test gap.
- **Managed-download metadata table**: the 2026-12 fix round aligned `KNOWN_ARCHIVES` with Chromium `156.0.8078.4` from playwright-core 1.64.1 (sizes and md5 values come from Google Cloud Storage `x-goog-hash`). A playwright-core upgrade must update it; unknown versions still fail closed.
- **Proxy and HTTPS only apply to managed launch**: `verify:managed` covers `custom` (plain HTTP forwarding, HTTPS `CONNECT` tunnels, Basic auth with the 407 challenge and replay), `direct` (`--no-proxy-server`, zero proxy entries) and `system`, using a local proxy server; the HTTPS fixture uses a self-signed PFX trusted temporarily with `certutil -addstore -user Root` and removed with `-delstore` at the end of the run, with no outbound network dependency.
- **Session rows are invisible to `runtime.evaluate`**: DSH sidebar session rows cannot be found by `querySelectorAll` inside `runtime.evaluate` (`textContent` omits the title while `innerText` has it), so the cross-restart replay drives them with Playwright locators and the sidebar search box (`input[placeholder="搜索会话名称"]`). That is a harness observation difference, not a plugin defect.

## 8. Config and RPC/Persistence Matrix (2026-10-24)

> Section 7 answers "does the feature work"; this section answers "does the configuration actually take effect" and "are the RPC boundary and its state durable".

### 8.1 Configuration matrix

`src/application/config.ts` exposes 21 options in three groups.

**Measured at runtime (13 checks, `npm run verify:config`)** — default config reaches the fixture site; `allowedOrigins` rejects an unlisted `localhost` variant while the listed origin still loads; `allowLoopback=false` yields `POLICY_DENIED loopback browser targets are disabled`; `allowPrivateNetwork=false` yields `POLICY_DENIED private-network browser targets are disabled`; `maxOutputChars=1000` truncates to 1001 characters ending in `…`; `maxUploadBytes=64` yields `POLICY_DENIED upload file is invalid or exceeds the configured size limit`; `uploadRoots=[dir]` yields `POLICY_DENIED upload path is outside configured roots`; `maxDownloadBytes=1024` yields `POLICY_DENIED download exceeds the configured size limit`; `artifactRoot` places `profile trace_*` output under the custom root; `externalCdpTimeoutMs=1000` fails a dead endpoint in 4 ms with `ECONNREFUSED`; `maxArtifactBytes=512` yields `ARTIFACT_TOO_LARGE … 512 byte limit`; `interceptionTimeoutMs=1000` auto-continues a paused request after about 1141 ms and empties `list_paused`.

**`managed-launch` only (5 options)** — `executablePath`, `headless`, `proxy` (including custom credentials), `chromiumDownloadSource`, `chromiumDownloadTimeoutMs`. They only apply when the plugin launches Chromium itself, and that path has no tool-surface call site in v2 (see 7.4), so they are now covered twice: at the schema/normalization level by `managed launch settings are normalized for the isolated browser path` in `tests/domain/policy.test.mjs` (`headless:false`, a relative `executablePath` resolved to an absolute one, `chromiumDownloadSource:auto`, `300000`, absent → `undefined`), `tests/provider/launch-config.test.mjs` (`browserLaunchNetwork` direct/custom proxy arguments, `executablePath` passthrough, split-view defaults and restore) and `tests/provider/chromium-manager.test.mjs` (npmmirror/official/auto attempt URLs and allowed hosts), and at the real-browser level by the 16 checks in `npm run verify:managed` (protected `persistentContext` / `launchSharedPersistentContext`, proxy modes, HTTPS `CONNECT`, shared context, offline install).

**`subagentInteractive` (1 option)** — while it stays `false`, calls originating from a `subagent` receive `{kind:'deny', reason:'delegated browser session cannot use …'}` for interactive browser tools, while top-level sessions follow `permissionPreset` (`src/application/security-policy.ts`); covered by the 8 cases in `tests/application/security-policy.test.mjs` (including defect #5 above, which put navigation, dialogs, hover/scroll, and tab navigation into the interactive set).

### 8.2 RPC and persistence matrix (16 checks, `npm run verify:rpc`)

| Group | Checks | Result |
| --- | --- | --- |
| Entry auth | UI without a token / wrong token / valid token returns 303 with `dsh-auth-*` / cookie alone loads the UI / cookie is httpOnly | 401 / 401 / pass / pass / pass |
| Call auth | anonymous `POST /api/browser-tools` / tampered cookie | `401 unauthorized` / `401 unauthorized` |
| Envelope contract | non-JSON body / JSON that is not a Connection RPC envelope | `400 body is not JSON` / `400 invalid Connection RPC envelope` |
| Route boundary | `GET /api/not-a-route` | 404, no RPC handler leak |
| Successful round trip | claim BrowserWorkbench through the real controller menu | badge becomes `DSH BrowserWorkbench（已锁定）` |
| Persistence (reload) | full-page reload keeps the claimed badge and a clean console | pass / pass |
| Persistence (Host restart, `verify:persist`) | `--phase=prepare` claims, opens the panel, records a marker (7/7); after a Host restart `--phase=verify` finds the session through the sidebar search, reads the claimed badge, and reopens the panel (5/5) | pass |

The persistence signal is that the claim lives in the Host session projection: a full reload drops every client-side state (and a Host restart drops the whole process), so a badge that still reads "claimed" afterwards came from the server. The success path cannot be reproduced over bare HTTP — `/api/browser-tools` only accepts the Connection transport envelope and answers `400 invalid Connection RPC envelope` to anything else — so the real UI drives it through the panel controller, complementing the boundary checks above.

### 8.3 Reproduce

```powershell
npm run verify:tools        # 145/145, real Chrome + local fixtures
npm run verify:extensions   # 19/19, local MV3 install / registry / popup / reject paths / apply
npm run verify:managed      # 16/16, managed launch / proxy modes / HTTPS CONNECT / offline install
npm run verify:config       # 13/13
npm run verify:rpc          # 16/16 (needs the sandbox instance and its token)
$env:DSH_VERIFY_URL = "http://127.0.0.1:31880/?token=<token>"; $env:DSH_VERIFY_TOKEN = "<token>"
npm run verify:instance     # 10/10
npm run verify:panel        # 33/33
npm run verify:persist -- --phase=prepare   # claim + marker
# restart the sandbox Host (new token), then:
npm run verify:persist -- --phase=verify    # 5/5
```

## 9. Changes This Round: Panel Slimming & Settings Binding (2026-10-26)

> This round collapses the client panel into a single live view, deletes the composer binding controls, and adds the settings-page three-way binding, host config write-back, and external CDP auto-connect. Sections 2, 7, and 8 describe the pre-change UI; their conclusions about the 9 views, the controller menu, and the composer control no longer hold (see 9.3). Only results actually measured this round are recorded here — any e2e script not yet rewritten is not counted as passing.

### 9.1 Static gates

| Gate | Command | Result |
| --- | --- | --- |
| Strict typecheck | `npm run typecheck` | 0 errors |
| Unit tests | `npm test` | 171 / 171 passed |
| Production build | `npm run build` | clean, emits `lib/client.js` and `lib/index.mjs` |

Unit tests adjusted to 171; input module and gesture cases removed while all remaining 171 tests pass cleanly.

### 9.2 Changes and how each was accepted

| Change | Code location | Acceptance this round |
| --- | --- | --- |
| Panel reduced to the live view | `src/client/components/panel/BrowserPanel.tsx` (only `TabBar` + `NavigationBar` + `LiveView`) | Opened the panel: no view switcher, no "open diagnostics" button, no Recorder controls, screencast renders (screenshot `assets/browser-workbench-panel.png`) |
| Eight view directories and the composer controls deleted | `src/client/components/views/{console,debugger,diagnostic,emulation,extensions,network,performance,provider}/`, `src/client/components/control/`, `src/client/hooks/{useAutoReveal,useControllerBinding,usePanelSync}.ts` | A clean build proves no stale references remain; client state modules are unit-tested |
| `guide` entry | `src/client/index.tsx` (`id: 'live'`, `order: 20`, `BrowserGlyph`) | The right sidebar "Get started" page shows the "Browser live view" card and it opens the panel (screenshot `assets/browser-workbench-entry.png`) |
| Settings-page binding section | `src/client/index.tsx` (`settings.section`, `id: 'browser'`, `order: 60`), `src/client/components/settings/BrowserSettingsSection.tsx` | Settings → "Browser" section: three switchable cards; `existing` expands the endpoint input with the `/json/version` hint (screenshots `assets/browser-workbench-settings.png`, `assets/browser-workbench-settings-existing.png`) |
| Binding write-back (`configEditor`) | `src/compat/config-editor.ts` | After switching, `- id: browser-tools` in `~/.dsh/profiles/<profile>/cordis.patch.yml` changes its `toolRegistrationMode` / `providerMode` / `externalCdpEndpoint` and hot-reloads; when not writable, the manual-edit hint appears |
| `disabled` mode | `src/application/config.ts`, `src/compat/rpc-dispatcher.ts` | After "Disable this plugin", `browser_*` disappears from the tool surface, `controller_status` returns `blockers: ['browser-tools-disabled']`, and the panel reports the disabled state |
| External CDP auto-connect | `ensureAutoProvider` in `src/runtime/runtime-core-foundation.ts` | With `providerMode: external` plus `externalCdpEndpoint`, a fresh session attaches to the already-running remote-debugging Chrome on first browser use, without `browser_provider connect` |
| Settings navigation icon | Host default gear | Removed the `MutationObserver` patch over host navigation DOM; the plugin no longer rewrites host structure |
| RPC surface change | `src/compat/rpc-dispatcher.ts` | `controller_overview` and `controller_set_browser_choice` are callable; `controller_set_registration_mode` no longer exists (calls report an unknown endpoint) |

> UI acceptance this round rests on hands-on use of the desktop Profile, evidenced by `assets/browser-workbench-{entry,panel,settings,settings-existing}.png`. Paths with no recorded evidence (the real external CDP auto-connect, the write-back failure branches, multi-session switching) are listed in 9.4 and are not claimed as proven.

### 9.3 Superseded historical claims (annotated, not deleted)

| Location | Original claim | Current status |
| --- | --- | --- |
| 7.2 "Real UI panel" | `verify:panel` 33/33 covering "controller menu activation → 9 panel views" | Rewritten for the live-only panel (live frame, address bar, display mode) and passing 8/8; see section 18 |
| 7.2 "Instance" | `verify:instance` 10/10 including the composer slot and binding control | Partially superseded: `conversation.input.right` is no longer registered, so those assertions must be rewritten and re-run |
| 7.3 defect #1 (composer slot crash) | Fixed by stabilizing `usePanelSync` callbacks | No longer applicable: `usePanelSync` is deleted and the composer control is gone entirely |
| 7.3 defect #4 (provider endpoint input lacked an accessible name) | Added `aria-label="远程调试地址"` in `ProviderView` | The component is deleted; the settings-page `existing` card's "browser debugging endpoint" input takes over |
| 7.4 "…drove all 9 panel views plus Provider connect…" | Nine views and Provider connect passed in the real UI | **Superseded**: the panel only hosts the live view; the Provider entry moved to the settings page |
| 7.4 "Managed launch is not exposed on the tool surface" | The provider only accepts `external-cdp` | Partially superseded: `providerMode: auto` launches a session browser again; `external` still only uses external CDP |
| 7.4 numbering / 8.3 reproduce list | `verify:panel` and `verify:rpc` counted as panel and RPC layers | Both rewritten and passing (`verify:panel` 8/8, `verify:rpc` 14/14); see section 18 |
| 8.1 "`config.ts` exposes 21 options" | 21 options | Now **22**: `externalCdpEndpoint` was added and `toolRegistrationMode` gained `disabled` |
| 8.2 "claim BrowserWorkbench through the real controller menu" | 16/16 covering the claim and persistence across reloads | The claim entry point is gone (`session-select` is no longer offered in the UI); the current RPC checks cover the auth boundary, envelope, and overview/status (14/14), see section 18 |

### 9.4 Not yet proven / follow-up

- `scripts/verify/e2e-panel.mjs` and `scripts/verify/e2e-rpc.mjs` have been rewritten and pass in the isolated sandbox; see section 18.
- The three settings write-back failure branches (no `configEditor` service, missing `browser-tools` entry, entry overridden by a home patch) are covered only by unit tests and manual scenarios; there is no e2e yet.
- The real external CDP auto-connect path (including the `PROVIDER_UNAVAILABLE` message on failure) needs a manual re-run against a real Chrome started with a remote-debugging port.
- The full `disabled` → re-enable round trip was only checked manually in a single session; concurrent switching across sessions is unverified.

### 9.5 Reproduce

```powershell
npm run typecheck
npm test          # 202 / 202
npm run build     # lib/client.js + lib/index.mjs

# Panel / settings acceptance (desktop profile, manual)
# open the DSH Web UI in the browser, then:
# 1. right sidebar "Get started" → "Browser live view" → panel opens with live view only
# 2. Settings → "Browser" → switch workbench / existing / off and, for "existing", fill the endpoint

# Neither of these counts as passing until rewritten
# npm run verify:panel
# npm run verify:rpc
```

## 17. 2026-12 Fix Round and Isolated Sandbox Verification

Environment: Windows, DSH `0.3.0-rc.2`, DSH-bundled Node `v24.22.3`; the Profile was `verify` under `.sandbox/home` (linked to this repository), leaving the desktop Profile untouched.

- `npm run typecheck`: 0 errors.
- `npm test`: 202/202 pass.
- `npm run build`: exit 0; emits `lib/index.mjs`, `lib/index.d.mts`, and `lib/client.js`.
- `node scripts/check-public-package.mjs`: 23 tarball entries, byte-identical to the worktree, including the new `locale/en.json`, `locale/zh.json`, and `icon.svg`.
- `npm run verify:tools`: 140/140 pass (real Chromium and local fixtures across the 29 tools).
- `npm run verify:config`: 13/13 pass.
- `npm run verify:extensions`: 19/19 pass.
- Isolated sandbox boot: `dsh --profile verify --port 31881 --no-open` started with its own `DSH_HOME`; the Web page exposed `window.__DSH_BOOT__` and the plugin style, the right-sidebar Start page showed the "Browser live view" card, clicking it rendered the `BrowserWorkbench` panel ("browser not started"), and the settings dialog showed the Browser section with its three binding cards. No console or page errors occurred. The sandbox server was stopped after verification.

Follow-up work (locale, runtime file split, verification-script rewrite, fresh-profile install/uninstall, managed and proxy checks) is recorded in section 18. `verify:tools` covers the runtime layer, not end-to-end DSH UI tool calls.

## 18. Follow-up and Final Sandbox Verification

- The client UI registers the `dsh-browser-workbench` namespace through `ctx.locale` with `zh`/`en` dictionaries; the right-sidebar entry, panel, and settings section take their visible copy from the active locale. The panel and settings components receive the framework-injected `t` through the slot `locale` option.
- Removed the `runtime.ts` / `runtime-actions.ts` forwarding files and updated all imports. SourceMap resolution moved to `src/diagnostics/diagnostic-source-map.ts`; the client build target is now `es2022`.
- Rewritten verification scripts were re-run in the isolated sandbox: `verify:instance` 10/10 in both `zh-CN` and `en-US` (guide and panel copy follow the active locale); `verify:panel` 8/8 (the browser is started through the authenticated RPC, then the real UI checks the live frame, address-bar navigation, and display-mode switch); `verify:rpc` 14/14 (auth boundary, Connection envelope, overview/status). `verify:managed` 16/16 (fixed certificate SHA-1 thumbprint matching and added `scripts/verify/make-fixture-certificate.ps1`; the HTTPS CONNECT check passes). `verify:tools` 140/140, `verify:config` 13/13, and `verify:extensions` 19/19 were re-run.
- Fresh Web profile: `verify-fresh` was created from the `web` template; after `dsh plugin --profile verify-fresh add <repo>` the profile booted (separate port and `DSH_HOME`) and `verify:instance` passed 10/10. After `dsh plugin --profile verify-fresh remove dsh-browser-workbench`, both the dependency and bundle entry were removed; a subsequent boot reported zero plugin styles, guide entries, and panel entries. The sandbox server and test browsers were stopped.
- Environment limits: macOS/Linux could not be verified on this machine; `verify:persist` targets the removed controller-selection UI and is not part of this regression.

## 19. DSH 0.3.0-rc.5 Compatibility Regression (2026-12-25)

Environment: Windows, the installed DSH `0.3.0-rc.5` Desktop (both `Runtime.getVersion` and the installed package report this version), DSH-bundled Node `v24.22.3`, and pnpm `11.28.5`. The isolated `verify` Profile lives under `.sandbox/home` and links to this repository. On the current Desktop Profile, `cordis_inspect` also confirms that the `browser` entry in `settings.section` and the `dsh-browser-workbench/browser` entry in `sidebar.right.pane.tab` are active.

- `pnpm install --no-frozen-lockfile`: every direct DSH dev dependency is on `0.3.0-rc.5`, Cordis is on `4.2.1`, the Cordis plugins on `1.2.1`, and Schemastery on `3.20.1`; `@deepseek-ai/dsh-session-data@0.3.0-rc.5` was added as a dev dependency and `pnpm peers check` reports no peer issues.
- `npm run typecheck`: 0 errors.
- `npm test`: 202/202 pass.
- `npm run build`: exit 0; emits `lib/index.mjs`, `lib/index.d.mts`, `lib/client.js`, and `lib/client.js.map`.
- `verify:tools`: 140/140; `verify:config`: 13/13; `verify:extensions`: 19/19; `verify:managed`: 16/16.
- Isolated DSH `0.3.0-rc.5` Web instance: `verify:instance` 10/10 (right-sidebar "Browser live view" guide card, `BrowserWorkbench` panel, Browser settings section, zero console/page errors); `verify:rpc` 14/14; `verify:panel` 8/8 (authenticated RPC starts a browser, live frame, address-bar navigation, display-mode switch).
- `node scripts/check-public-package.mjs`: the rc11 tarball's 23 files are byte-identical to the worktree.
- Fresh-profile install/uninstall was not re-run in this round; its latest record remains the rc10 run on DSH `0.3.0-rc.2`. macOS/Linux hardware verification remains pending.

## 20. DSH 0.4.0-rc.1 Compatibility Regression (2026-12-29)

Environment: Windows, the installed DSH `0.4.0-rc.1` Desktop (both `Runtime.getVersion` and the installed package report this version), DSH-bundled Node `v24.22.3`, and pnpm `11.28.5`. The current Desktop Profile links to this repository and the host hot-loaded the plugin.

- Upgrade guides: all entries in `v0.4.0-alpha.1`, `v0.4.0-alpha.2`, and `v0.4.0-alpha.3` were reviewed; two migrations apply: the LLM type-map declaration entry (`@deepseek-ai/dsh-llm/types`) and the associated service key (`uiSession:sessionStatus`). The plugin does not use the other changed surfaces.
- Dependencies: after `pnpm install`, every direct DSH dev dependency is on `0.4.0-rc.1`, Cordis is `4.3.0`, Cordis include/loader/group are `1.3.0`, and Schemastery is `3.21.0`.
- `pnpm typecheck`: 0 errors.
- `pnpm test`: 202/202 pass.
- `pnpm build`: exit 0; emits `lib/index.mjs`, `lib/index.d.mts`, `lib/client.js`, and `lib/client.js.map`.
- Runtime: `list_bundles` no longer returns `incompatible-version`; `list_plugins` reports `include:browser-tools` as `enabled: true` / `fiberPhase: active`; `cordis_inspect` confirms the client `settings.section` `browser` entry and the `sidebar.right.pane.tab` `dsh-browser-workbench/browser` entry are both `active: true`.
- Desktop: the right-sidebar `BrowserWorkbench` tab opens and renders the live view; `browser_tabs list`, `browser_live_view status`, and `browser_provider list` succeed.
- Not re-run in this round: `verify:tools`, `verify:config`, `verify:extensions`, `verify:managed`, `verify:instance`, `verify:panel`, `verify:rpc`, `verify:persist`, and `check-public-package`; section 19 records the earlier `0.3.0-rc.5` run.
