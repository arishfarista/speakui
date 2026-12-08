# speakUI Build Progress

Tracking implementation across Phases 1–6 for **speakUI** (A2UI v1.0 React renderer & replay playground).

## Phase Checklist

### Phase 1: Monorepo & Documentation Foundation

- [x] Root `package.json` (`private`, `type: "module"`, `dev`, `build`, `lint`, `typecheck`, `test`)
- [x] `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.env.example`
- [x] Workspace packages `@speakui/core`, `@speakui/fixtures`, `@speakui/react`
- [x] Host Vite + React + TypeScript app `@speakui/playground`
- [x] Automated `@speakui/core` boundary enforcement (ESLint rules + Vitest test)
- [x] `docs/supported-subset.md` and `docs/PROGRESS.md`
- [x] `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passing

### Phase 2: Protocol Core (`@speakui/core`)

- [x] Strict Zod v1.0 schemas for `agent_to_renderer` and `renderer_to_agent` envelopes
- [x] Validation rejecting legacy v0.9 fields (such as `theme` on `createSurface`, unprefixed `path`/`call`/`checks`)
- [x] Bounded recursion depth, message size limits, and URL scheme allowlist (`https`, `mailto`)
- [x] Non-throwing message processor producing typed errors while preserving valid surface state
- [x] Surface store with subscription support and RFC 6901 JSON Pointer data model updates
- [x] Behavioral unit tests for processor, store, bindings, and error reporting

### Phase 3: Fixtures & Replay Transport (`@speakui/fixtures`)

- [x] Recorded A2UI v1.0 JSON stream scenarios (single-message instantiation, streaming updates, forms/validation, error cases)
- [x] Fixture schema validation test ensuring every fixture passes `@speakui/core`
- [x] Deterministic replay transport supporting step, play/pause, speed, and reset controls

### Phase 4: React Renderer & Trusted Catalog (`@speakui/react`)

- [x] Surface renderer subscribed to `@speakui/core` store with `aria-live` status announcements
- [x] Trusted v1.0 basic catalog components (`Text`, `Button`, `TextField`, `CheckBox`, `Card`, `Row`, `Column`, etc.)
- [x] Streamdown text wrapper (no `dangerouslySetInnerHTML`)
- [x] Dynamic `@path` two-way bindings, allowlisted `@call` functions, `@accessibility`, and `@checks` validation
- [x] Component and surface error boundaries emitting typed `renderer_to_agent` `error` messages

### Phase 5: Playground App (`@speakui/playground`)

- [x] Scenario picker and replay transport controls (play, pause, step, speed, reset)
- [x] Live surface stage with accessible keyboard navigation and visible focus
- [x] Inspector panels for incoming wire stream, surface tree, data model, and emitted `action`/`error` envelopes

### Phase 6: Accessibility, Security & Release Hardening

- [x] End-to-end keyboard and screen-reader accessibility audit (`vitest-axe` across `@speakui/react` & `@speakui/playground` + `react-aria-components` keyboard & ARIA checks)
- [x] Security audit (URL scheme checks, payload size/depth/component bounds tests, zero unsafe sinks verified via static grep)
- [x] GitHub Actions CI (`.github/workflows/ci.yml`) running `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`
- [x] GitHub Pages deployment (`.github/workflows/deploy.yml` + `base: '/speakui/'` in `apps/playground/vite.config.ts`) and contributor `README.md` polish

---

## Phase 1 Log

### What was built

- Root monorepo configuration (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `vitest.config.ts`, `.gitignore`, `.env.example`).
- Workspace packages `@speakui/core`, `@speakui/fixtures`, `@speakui/react`, and `@speakui/playground` with clean ESM `exports` and TypeScript project configs.
- Strict `@speakui/core` isolation enforced at three layers: `tsconfig.base.json` excludes DOM libs, `eslint.config.mjs` forbids React imports and DOM globals in `packages/core/src/**`, and `packages/core/test/boundary.test.ts` verifies dependencies, `tsconfig.json`, and source files.
- Engineering documentation in `docs/supported-subset.md` and `docs/PROGRESS.md`.

### Assumptions & Deviations

- **Dev tooling confirmation**: Installed `eslint`, `@eslint/js`, `typescript-eslint`, `vitest`, `vite`, `@vitejs/plugin-react`, `react`, `react-dom`, `@types/react`, `@types/react-dom`, and `typescript` after confirming with the owner per `AGENTS.md`.
- **Workspace pnpm store**: Configured `storeDir: .pnpm-store` and `allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml` so workspace commands run cleanly inside the sandbox.
- **TypeScript `moduleResolution`**: `tsconfig.base.json` uses `"module": "NodeNext"` and `"moduleResolution": "NodeNext"` for strict ESM library emission (`@speakui/core`, `@speakui/fixtures`, `@speakui/react`), while `apps/playground/tsconfig.json` overrides to `"module": "ESNext"` and `"moduleResolution": "bundler"` for Vite.

---

## Phase 2 Log

### What was built

- [`packages/core/src/security.ts`](file:///Users/mymac/Development/speakui/packages/core/src/security.ts): Pure ES2022 UTF-8 byte counter, iterative JSON depth guard (`measureJsonDepth`), prototype-pollution key guard (`isSafePropertyKey`), and pure RFC 3986 `https`/`mailto` URL allowlist (`isSafeUrl`) without DOM globals.
- [`packages/core/src/jsonPointer.ts`](file:///Users/mymac/Development/speakui/packages/core/src/jsonPointer.ts): RFC 6901 JSON Pointer parser/getter/setter with immutable structural-sharing updates and `pathsOverlap` prefix matching.
- [`packages/core/src/schemas.ts`](file:///Users/mymac/Development/speakui/packages/core/src/schemas.ts): Strict A2UI v1.0 Zod schemas (`DynamicString`, `DynamicNumber`, `DynamicBoolean`, `DynamicStringList`, `ChildList`, `AccessibilityAttributes`, `CheckRule`, `ComponentNode`, `AgentToRendererMessage`, `RendererToAgentMessage`), legacy v0.9 rejections (`theme` on `createSurface`, unprefixed `path`/`call`/`checks`), safe non-throwing parsers (`parseAgentMessage`, `parseAgentMessageJson`, `parseRendererMessage`), and `toErrorEnvelope`.
- [`packages/core/src/resolver.ts`](file:///Users/mymac/Development/speakui/packages/core/src/resolver.ts): Dynamic `@path` and allowlisted `@call` resolver (`formatString`, `regex`, `@index`), `@checks` evaluator, action context resolver, and runtime `resolveSafeUrl`.
- [`packages/core/src/store.ts`](file:///Users/mymac/Development/speakui/packages/core/src/store.ts): Multi-surface reactive `SurfaceStore` with `subscribePath(surfaceId, path, listener)` compatible with `useSyncExternalStore`, two-way `setDataAtPath`, and `restoreSnapshot` diff notifications.
- [`packages/core/src/processor.ts`](file:///Users/mymac/Development/speakui/packages/core/src/processor.ts): Non-throwing `StreamProcessor` with precomputed immutable timeline snapshots (`loadStream`, `processChunk`, `stepForward`, `stepBackward`, `seekTo`, `reset`) and `buildActionMessage`.
- Behavioral unit tests across 4 Vitest suites (22 tests) verifying boundaries, schemas, resolver, store subscriptions, and timeline scrubbing.

### Assumptions & Deviations

- **Spec-over-prompt correction (`action.sourceComponentId`)**: The Phase 2 prompt listed `componentId` on `action`, whereas the official A2UI v1.0 `renderer_to_agent.json` specification requires `sourceComponentId`. Per `AGENTS.md` ("If a prompt conflicts with the v1.0 spec, follow the spec and say so in your report"), `@speakui/core` implements `sourceComponentId`.
- **`createSurface.catalogId` optionality**: Per A2UI v1.0 spec, `catalogId` on `createSurface` is optional and defaults to `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json` (`DEFAULT_CATALOG_ID`) when omitted.
- **Root JSON Pointer normalization**: Per A2UI v1.0 `updateDataModel` semantics, both `""` and `"/"` normalize to the surface data model root.

### Open Questions

- Which exact subset of the A2UI v1.0 basic catalog components (beyond `Text`, `Button`, `TextField`, `CheckBox`, `Card`, `Row`, `Column`, `List`, `Image`, `Link`) should ship in Phase 4?

### TODOs

- Phase 4: Confirm `streamdown` dependency with the owner before adding it to `@speakui/react`.

---

## Phase 3 Log

### What was built

- [`packages/fixtures/src/types.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/types.ts): Typed fixture schema (`FixtureScenario`, `FixtureFrame` covering `textChunk`, `agentMessage`, `localDataUpdate`, `clientAction`, plus `ConditionalBranch` / `BranchCondition`).
- [`packages/fixtures/src/scenarios/tripPlanner.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/scenarios/tripPlanner.ts): `trip-planner` scenario with narrative markdown, `createSurface`, `updateDataModel`, `updateComponents` (`@path`, `formatString`, `regex`, `@index`, `@accessibility`, `@checks`), simulated slider adjustments, hotel filtering, `submit_booking` action, receipt state, and conditional branches (`budget-value-tier`, `extended-stay-discount`).
- [`packages/fixtures/src/scenarios/expenseReport.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/scenarios/expenseReport.ts): `expense-report` scenario showcasing single-message `createSurface` instantiation, category selection, policy-checked amount input (`@checks`), `approve_expenses` action, and `approval-receipt-banner` branch.
- [`packages/fixtures/src/scenarios/chaosSession.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/scenarios/chaosSession.ts): `chaos-session` exercising out-of-order `updateDataModel`, legacy v0.9 `theme`, unsafe `javascript:` URL, malformed `@path` binding, unknown component type (`UnregisteredQuantumChart`), and mid-stream recovery.
- [`packages/fixtures/src/player.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/player.ts): Pure-TS deterministic `FixturePlayer` supporting `load`, `stepForward`, `stepBackward`, `seekTo`, `reset`, `play`, `pause`, `setSpeed`, `evaluateBranches`, `applyBranch`, and `subscribe`.
- [`packages/fixtures/test/fixtures.test.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/test/fixtures.test.ts): Automated Vitest suite validating all fixtures against `@speakui/core` schemas and `StreamProcessor`, end-to-end replay, conditional branches, and `chaos-session` resilience.
- Strengthened [`packages/core/src/schemas.ts`](file:///Users/mymac/Development/speakui/packages/core/src/schemas.ts) `validateNestedValue` to reject malformed `@path` pointers and invalid `@call` structures inside `.passthrough()` component properties (caught by `chaos-session` testing).

### Assumptions & Deviations

- **Spec-aligned `sourceComponentId` in `clientAction`**: Simulated `renderer_to_agent` `action` frames in fixtures use `sourceComponentId` per the official A2UI v1.0 specification.
- **Explicit `localDataUpdate` frame kind**: Represented simulated local slider/input interactions as `localDataUpdate` frames so `FixturePlayer` can replay user-driven `setDataAtPath` mutations separately from agent-to-renderer `updateDataModel` messages.
- **In-package `ReplayScheduler`**: `FixturePlayer` accepts an optional `ReplayScheduler` so timer-driven playback works in browsers and can be tested deterministically without DOM globals in `@speakui/fixtures`.

### Open Questions

- Should Phase 5 Playground expose live branch triggers automatically when a user adjusts a bound slider in the UI, or show a "Branch available" prompt?

### TODOs

- Phase 5: Build the interactive playground UI in `@speakui/playground`.

---

## Phase 4 Log

### What was built

- [`packages/react/src/hooks.ts`](file:///Users/mymac/Development/speakui/packages/react/src/hooks.ts): Granular `useSyncExternalStore` hooks (`useSurfaceState`, `useSurfaceDataPath`, `useBoundValue`, `useCheckValidation`, `extractBoundPath`) with referentially cached derived snapshots so leaf components only re-render when their bound `@path` values change.
- [`packages/react/src/catalog.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/catalog.tsx): Trusted `BASIC_CATALOG` built with `react-aria-components` and Tailwind CSS:
  - Layout: `Column`, `Row`, `Card`, `Divider`, `List`
  - Display: `Text`, `Badge`, `Image`, `Link`, `MarkdownText`
  - Interactive two-way bound controls: `Button`, `TextField`, `NumberField`, `Slider`, `Checkbox` (`CheckBox`), `Select` (`ChoicePicker`)
  - Full `@accessibility` (`label`, `description`, `live`, `hidden`), `@checks` validation error surfacing / button gating, and runtime `isSafeUrl` (`https`, `mailto`) checks without `dangerouslySetInnerHTML`.
- [`packages/react/src/A2UISurface.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/A2UISurface.tsx): `<A2UISurface />` supporting static `ChildList` arrays, data-bound `{ componentId, path }` templates with `@index` context, `maxDepth` recursion guard, `aria-live` surface status, and per-node error boundary isolation.
- [`packages/react/src/ErrorBoundary.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/ErrorBoundary.tsx): `ComponentErrorBoundary` (emitting typed `renderer_to_agent` `error` envelopes on render faults) and `UnknownComponentFallback`.
- [`packages/react/src/AgentMarkdownStream.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/AgentMarkdownStream.tsx): `<AgentMarkdownStream />` wrapping `streamdown` + `@streamdown/code` with `skipHtml`, `urlTransform` (`https`/`mailto` allowlist), and `linkSafety`.
- [`apps/playground/vite.config.ts`](file:///Users/mymac/Development/speakui/apps/playground/vite.config.ts) and [`apps/playground/src/index.css`](file:///Users/mymac/Development/speakui/apps/playground/src/index.css): Configured `@tailwindcss/vite` and monorepo Tailwind `@source` directives for `@speakui/react`, `streamdown`, and `@streamdown/code`.
- [`packages/react/test/surface.test.tsx`](file:///Users/mymac/Development/speakui/packages/react/test/surface.test.tsx): Vitest + `@testing-library/react` + `vitest-axe` behavioral and accessibility test suite.

### Assumptions & Deviations

- **Companion dependencies confirmed**: Installed `@tailwindcss/vite`, `tailwindcss`, `@streamdown/code`, `jsdom`, and `@testing-library/user-event` after confirming with the owner per `AGENTS.md`.
- **Catalog aliases**: Registered both `Checkbox`/`CheckBox` and `Select`/`ChoicePicker` in `BASIC_CATALOG`, and included `List` and `Link` alongside the prompt's primitives so all Phase 3 fixtures render cleanly.
- **Landmark uniqueness on `Card`**: Unlabeled `Card` nodes render as `<div>` containers, while `Card` nodes with explicit `@accessibility.label` render as `<section>` landmarks (with item index suffix inside list templates) to satisfy WCAG / `axe` `landmark-unique`.

### Open Questions

- Should Phase 5 Playground include a light/dark theme toggle or follow system `color-scheme`?

### TODOs

- Phase 6: Run accessibility & security audits, add GitHub Actions CI, and polish contributor README.

---

## Phase 5 Log

### What was built

- [`apps/playground/src/App.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/App.tsx): Integrated multi-pane workbench coordinating `FixturePlayer`, live `SurfaceStore` subscriptions, conditional branch evaluation, simulated offline prompt replies, light/dark theme toggle (`.dark` variant), and Chaos Mode probe injection.
- [`apps/playground/src/components/TopNav.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/TopNav.tsx): Top navigation bar with `speakUI` branding, `A2UI v1.0` badge, scenario selector (`trip-planner`, `expense-report`, `chaos-session`), theme toggle, and quick reset.
- [`apps/playground/src/components/ConversationCanvas.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/ConversationCanvas.tsx): Left pane rendering `<AgentMarkdownStream />` chunks, live `<A2UISurface />` widgets, `aria-live="polite"` stream status banner, conditional branch triggers, and stream-aware simulated prompt bar.
- [`apps/playground/src/components/StreamInspector.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/StreamInspector.tsx): Top-right Protocol Stream Inspector listing chronological `agent_to_renderer` v1.0 frames with operation badges, collapsible JSON viewers, and click-to-jump time travel (`seekTo`).
- [`apps/playground/src/components/DebuggerDrawer.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/DebuggerDrawer.tsx): Bottom-right WAI-ARIA 3-tab debugger (`Data Model` with path/value filtering, `Action Log` with emitted `renderer_to_agent` actions, and `Errors` with count badge and structured diagnostics).
- [`apps/playground/src/components/TransportBar.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/TransportBar.tsx): Bottom bar with Play/Pause, Step Back/Forward, timeline scrubber, speed selector (`0.25x`–`4x`), Chaos Mode toggle, and Inject Malformed Frame button.
- [`apps/playground/test/playground.test.tsx`](file:///Users/mymac/Development/speakui/apps/playground/test/playground.test.tsx): Vitest + `@testing-library/react` + `vitest-axe` tests covering scenario switching, theme toggle, Data Model filtering, live actions, Chaos Mode injection, time-travel jump, prompt bar disabling while playing, chronological interleaving, and zero `axe` violations.
- **Ordered Conversation Feed Refactor**:
  - Added [`packages/fixtures/src/feed.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/feed.ts) (`ConversationFeedItem`, `reduceConversationFeed`, `projectConversationFeed`) keeping `@speakui/core` pure A2UI v1.0 while projecting `textChunk` (including `append`/matching-ID delta merging) and `createSurface`/`deleteSurface` events in arrival order.
  - Updated [`packages/fixtures/src/player.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/player.ts) to store deterministic `feed` snapshots per timeline entry and expose `getFeed()`.
  - Wired `streamdown/styles.css` in [`apps/playground/src/index.css`](file:///Users/mymac/Development/speakui/apps/playground/src/index.css) and `animated={isStreaming}` / `caret` in [`packages/react/src/AgentMarkdownStream.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/AgentMarkdownStream.tsx).
  - Unified [`apps/playground/src/components/ConversationCanvas.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/ConversationCanvas.tsx) and [`apps/playground/src/App.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/App.tsx) around a single `feed.map(...)` loop including simulated offline prompts.
- **Playback Pacing & Speed-Aware Streamdown Reveal**:
  - Raised `DEFAULT_STEP_DELAY_MS` to `600ms` in [`packages/fixtures/src/player.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/player.ts) and updated frame `delayMs` values across `tripPlanner.ts`, `expenseReport.ts`, and `chaosSession.ts` (`650–950ms` on narrative/UI steps, `500–700ms` on data updates).
  - Added `0.25x` speed option in [`apps/playground/src/components/TransportBar.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/TransportBar.tsx) and wired `speed` through `App.tsx` and `ConversationCanvas.tsx`.
  - Added `speed`, `animated`, `animateOptions`, and `resolveMarkdownAnimateOptions` (`blurIn`, `450ms` duration, `45ms` stagger, `3000ms` maxBacklogMs scaled inversely by `speed`) in [`packages/react/src/AgentMarkdownStream.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/AgentMarkdownStream.tsx), keeping `animated` enabled on the trailing assistant message across subsequent non-text frames while keeping `caret` tied to the actively streaming message.
- **Interactive `trip-planner`, Scoped Template Bindings & Offline Simulator**:
  - Added [`isValidBindingPath`](file:///Users/mymac/Development/speakui/packages/core/src/jsonPointer.ts) and [`resolveScopedPath`](file:///Users/mymac/Development/speakui/packages/core/src/jsonPointer.ts) in `@speakui/core` and wired `scopePath` through [`resolver.ts`](file:///Users/mymac/Development/speakui/packages/core/src/resolver.ts), [`schemas.ts`](file:///Users/mymac/Development/speakui/packages/core/src/schemas.ts), [`hooks.ts`](file:///Users/mymac/Development/speakui/packages/react/src/hooks.ts), [`A2UISurface.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/A2UISurface.tsx), and [`catalog.tsx`](file:///Users/mymac/Development/speakui/packages/react/src/catalog.tsx) so template `ChildList` items resolve item-scoped relative `@path` bindings and `${...}` interpolations alongside root paths.
  - Added responsive `grid` / `carousel` `List` layouts and an accessible `onError` fallback placeholder in [`ImageComponent`](file:///Users/mymac/Development/speakui/packages/react/src/catalog.tsx) while keeping `https://` allowlisting strict.
  - Upgraded [`tripPlanner.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/scenarios/tripPlanner.ts) to seed 4 Montreal hotels (with `https://` Unsplash photos, `imageAlt`, and `bookingUrl`), initially stream up to the 3-card interactive checkpoint (`nights: 3`, `budget: 220`), and pause for user input.
  - Wired live `/trip/budget` and `/trip/nights` filtering (`computeFilteredMontrealHotels`) and `book_hotel` confirmation receipt handling in [`App.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/App.tsx), logging synthetic `updateDataModel`/`updateComponents` messages to the Protocol Stream Inspector and actions to the Action Log.
- **Stream Inspector Auto-Scroll & Slider Release Commits**:
  - Added sticky bottom auto-scroll (`scrollTop = scrollHeight` on incoming entries while within 24px of the bottom, pausing when scrolled up and re-arming on empty reset) in [`apps/playground/src/components/StreamInspector.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/StreamInspector.tsx) with test coverage in [`apps/playground/test/playground.test.tsx`](file:///Users/mymac/Development/speakui/apps/playground/test/playground.test.tsx).
  - Updated [`SliderComponent`](file:///Users/mymac/Development/speakui/packages/react/src/catalog.tsx) to preview `draftValue` smoothly during pointer/mouse/touch dragging and commit once to the store and `onDataChange` on release (`onChangeEnd`), avoiding intermediate `updateDataModel` / `filter_hotels` floods while preserving immediate keyboard step updates (covered in [`packages/react/test/surface.test.tsx`](file:///Users/mymac/Development/speakui/packages/react/test/surface.test.tsx)).
  - Added reactive `disabled` binding evaluation in [`ButtonComponent`](file:///Users/mymac/Development/speakui/packages/react/src/catalog.tsx), wired `disabled: { '@path': '/trip/bookingConfirmed' }` on `book-hotel-btn` in [`tripPlanner.ts`](file:///Users/mymac/Development/speakui/packages/fixtures/src/scenarios/tripPlanner.ts) (with duplicate-action guard in [`App.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/App.tsx)), and added sticky auto-scroll plus forced scroll-to-bottom on booking confirmation / user prompt messages in [`ConversationCanvas.tsx`](file:///Users/mymac/Development/speakui/apps/playground/src/components/ConversationCanvas.tsx).

### Assumptions & Deviations

- **Offline simulated prompt bar**: Follow-up prompts submitted via the simulated prompt bar evaluate against local fixture branches and active store state with zero runtime network calls per `AGENTS.md`.
- **Chaos Mode probes**: Toggling Chaos Mode activates live chaos status and cycles through four representative adversarial A2UI payloads (`theme` on `createSurface`, `javascript:` URL, malformed `@path`, and missing surface ID) on `Inject Malformed Frame`.

### Open Questions

- Should Phase 6 CI also run Playwright/browser smoke tests or keep `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` as the required checks?

### TODOs

- Completed in Phase 6.

---

## Phase 6 Log

### What was built

- [`.github/workflows/ci.yml`](file:///Users/mymac/Development/speakui/.github/workflows/ci.yml): GitHub Actions CI triggered on pushes to `main` and all pull requests, setting up `pnpm` (v12) and Node.js 22 LTS with `pnpm` store caching and running `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.
- [`.github/workflows/deploy.yml`](file:///Users/mymac/Development/speakui/.github/workflows/deploy.yml): GitHub Pages deployment workflow triggered on pushes to `main` (and `workflow_dispatch`), building the monorepo and deploying `apps/playground/dist` using `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` with `pages: write` and `id-token: write` permissions.
- [`apps/playground/vite.config.ts`](file:///Users/mymac/Development/speakui/apps/playground/vite.config.ts): Configured `base: '/speakui/'` so production assets resolve cleanly under `https://arishfarista.github.io/speakui/` without colliding with root paths; audited `apps/playground` for hardcoded root-relative asset references (only `/src/main.tsx` in [`apps/playground/index.html`](file:///Users/mymac/Development/speakui/apps/playground/index.html), rewritten by Vite under `/speakui/assets/...`).
- [`README.md`](file:///Users/mymac/Development/speakui/README.md): Polished project documentation covering architecture data flow, workspace layout, A2UI v1.0 protocol support summary, local setup commands, CI/Pages workflows, and live demo URL (`https://arishfarista.github.io/speakui/`).
- **Security & Accessibility Verification**: Verified zero unsafe sinks (`dangerouslySetInnerHTML`, `eval`, `new Function`) across all workspace `src` directories, verified URL allowlisting (`https`, `mailto`) and bounded message size/depth/component limits in `@speakui/core` tests, and verified `vitest-axe` zero violations across `@speakui/react` and `@speakui/playground` suites.

### Assumptions & Deviations

- **pnpm version in GitHub Actions**: Pinned `pnpm/action-setup@v4` with `version: 12` to match the local lockfile (`lockfileVersion: '9.0'`) and `pnpm-workspace.yaml` (`allowBuilds`).
- **Accessibility verification scope**: Automated `vitest-axe` and keyboard interaction checks run in CI; manual screen-reader (VoiceOver/NVDA) testing in a live browser remains recommended post-deploy.

### Open Questions

- None.

### TODOs

- Optional future enhancement: add Playwright browser smoke tests against `https://arishfarista.github.io/speakui/` or `vite preview`.
