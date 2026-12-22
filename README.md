# speakUI

An open-source, accessible React renderer for the **A2UI v1.0** (`"version": "1.0"`) protocol and a static, browser-only playground for replaying recorded agent streams.

- **Live Playground:** https://arishfarista.github.io/speakui/
- **Repository:** https://github.com/arishfarista/speakui
- **Pinned Protocol Spec:** [A2UI v1.0](https://a2ui.org/specification/v1.0-a2ui/) — documented subset in [`docs/supported-subset.md`](docs/supported-subset.md)

## Architecture

speakUI separates protocol validation and state management from React UI rendering:

```text
source -> transport -> validate -> processor -> store -> renderer -> action -> transport
```

- **`packages/core` (`@speakui/core`)**: Pure TypeScript library with zero React or DOM imports. Implements strict A2UI v1.0 Zod schemas (`parseAgentMessage`, `parseAgentMessageJson`, `parseRendererMessage`), non-throwing `StreamProcessor` with immutable timeline snapshots, reactive `SurfaceStore` with RFC 6901 JSON Pointer subscriptions (`subscribePath`), dynamic `@path`/`@call` resolution, and security bounds.
- **`packages/fixtures` (`@speakui/fixtures`)**: Deterministic, offline-replayable A2UI v1.0 sessions (`trip-planner`, `expense-report`, `chaos-session`), chronological feed projection (`reduceConversationFeed`), and `FixturePlayer` transport with play/pause, stepping, seeking, speed scaling, and conditional branches.
- **`packages/react` (`@speakui/react`)**: Accessible `<A2UISurface />` renderer and trusted `BASIC_CATALOG` built with `react-aria-components` and Tailwind CSS, `<AgentMarkdownStream />` (via `streamdown` and `@streamdown/code`), `@accessibility` ARIA mapping, `@checks` validation, and `ComponentErrorBoundary`.
- **`apps/playground` (`@speakui/playground`)**: Vite + React workbench with scenario selector, live surface stage, sticky auto-scrolling Protocol Stream Inspector, WAI-ARIA 3-tab debugger (`Data Model`, `Action Log`, `Errors`), timeline transport bar (`0.25x`–`4x`), Chaos Mode injection, and light/dark theme toggle.

## A2UI v1.0 Protocol Support

- **Strict v1.0 Envelopes:** Accepts `"version": "1.0"` `agent_to_renderer` (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`) and emits `renderer_to_agent` (`action`, `error`). Legacy v0.9 properties (such as `theme` on `createSurface` and unprefixed `path`/`call`/`checks` keys) are rejected with typed diagnostics without corrupting valid surfaces.
- **Dynamic Bindings & Functions:** Supports `{"@path": "..."}` two-way JSON Pointer bindings (including item-scoped relative bindings inside `ChildList` templates) and allowlisted `{"@call": "..."}` expressions (`formatString`, `regex`, `@index`).
- **Trusted Catalog Components:**
  - Layout: `Column`, `Row`, `Card`, `Divider`, `List`
  - Display: `Text`, `Badge`, `Image`, `Link`, `MarkdownText`
  - Interactive: `Button`, `TextField`, `NumberField`, `Slider`, `Checkbox` (`CheckBox`), `Select` (`ChoicePicker`)
- **Security & Accessibility:** Zero `dangerouslySetInnerHTML`, `eval`, or `new Function`; strict `https:`/`mailto:` URL allowlisting; bounded message bytes, component counts, and JSON recursion depth; keyboard navigation, visible focus rings, `aria-live` stream status updates, and `vitest-axe` automated checks.

## Workspace Layout

```text
speakui/
├── .github/workflows/
│   ├── ci.yml                # Lint, typecheck, test, and build on push/PR
│   └── deploy.yml            # GitHub Pages deployment for apps/playground
├── apps/
│   └── playground/           # Vite + React workbench (@speakui/playground)
├── docs/
│   ├── PROGRESS.md           # Phase 1–6 build tracker
│   └── supported-subset.md   # Pinned A2UI v1.0 subset specification
├── packages/
│   ├── core/                 # Pure TS schemas, processor, store (@speakui/core)
│   ├── fixtures/             # Recorded v1.0 streams & player (@speakui/fixtures)
│   └── react/                # Accessible renderer & catalog (@speakui/react)
├── AGENTS.md                 # Standing project rules & invariants
├── package.json
└── pnpm-workspace.yaml
```

## Local Setup

Requires **Node.js >= 22** and **`pnpm`**.

```bash
# Install workspace dependencies
pnpm install

# Start the interactive playground (served at http://localhost:5173/speakui/)
pnpm dev

# Run ESLint across all packages and apps
pnpm lint

# Build workspace libraries and typecheck all TypeScript projects
pnpm typecheck

# Run all Vitest suites
pnpm test

# Build all packages and the production Vite playground bundle
pnpm build
```

## CI & GitHub Pages Deployment

- **CI (`.github/workflows/ci.yml`):** Runs `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` on pushes to `main` and all pull requests.
- **GitHub Pages (`.github/workflows/deploy.yml`):** Builds the monorepo (`apps/playground` configured with `base: '/speakui/'` in [`apps/playground/vite.config.ts`](apps/playground/vite.config.ts)) and deploys `apps/playground/dist` to https://arishfarista.github.io/speakui/ on pushes to `main`.
