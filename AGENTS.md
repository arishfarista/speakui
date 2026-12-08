# speakUI: standing rules for every phase

## Project

speakUI is an open-source, accessible React renderer for the A2UI protocol (agents describe UI as declarative JSON; the client renders it from a trusted component catalog), plus a playground that replays recorded agent streams. It is a static, browser-only app. No backend, ever, unless the owner asks.

## Hard rules

- Pinned spec: Support **A2UI v1.0** (`"version": "1.0"`) exclusively. Never guess A2UI message shapes. Verify against the official v1.0 spec and docs (`https://a2ui.org/specification/v1.0-a2ui/` and `https://github.com/a2ui-project/a2ui`) before writing schemas or fixtures. The pinned subset lives in `docs/supported-subset.md`. If a prompt conflicts with the v1.0 spec, follow the spec and say so in your report.
- Package manager: Always use `pnpm` across all workspaces. Never use `npm` or `yarn` or commit lockfiles other than `pnpm-lock.yaml`.
- TypeScript strict, ESM only, no `any`, no `@ts-ignore` without a comment explaining why.
- Security: never use `dangerouslySetInnerHTML`, `eval`, or `new Function`. Never execute agent output. Allowlist URL schemes (`https`, `mailto`) for any link or image. Bound recursion depth and message size.
- Never commit secrets. Read keys only from environment variables in Node scripts, or from user input at runtime. Never use a `VITE_` prefix for a secret. Keep `.env.local` in `.gitignore` and maintain `.env.example`.
- Ask before adding a dependency that the phase prompt does not name.
- Keep protocol logic in `packages/core` with no React or DOM imports.
- No runtime network calls in the app unless a phase explicitly adds a live mode.

## Architecture

`packages/core` (types, Zod schemas, processor, store), `packages/fixtures` (recorded scenarios), `packages/react` (renderer, catalog components, and Streamdown text wrapper), `apps/playground` (Vite + React).
Data flow: source -> transport -> validate -> processor -> store -> renderer -> action -> transport.

## Quality bar

- Accessibility first: semantic HTML, labels, roles, keyboard support, visible focus, and an `aria-live` status for streaming changes.
- The processor never throws. Bad input becomes typed errors and valid state is preserved.
- Every phase ends with `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` all passing.
- Tests describe behavior (inputs and outputs), not implementation details.

## Written by hand vs generated

The owner writes or closely reviews: Zod schemas, the processor, the store and subscription logic, security checks, and ADRs. You may generate: scaffolding, config, CI, repetitive component wrappers, test boilerplate, and docs formatting. Flag anything you were unsure about.

## Workflow

- Start every phase by reading this file and `docs/PROGRESS.md`.
- Work step by step with one small commit per step and imperative commit messages.
- Finish every phase by updating `docs/PROGRESS.md`: what was built, deviations, open questions, TODOs.
- Do not start work outside the current phase. Put ideas in the TODO list in `docs/PROGRESS.md`.
- When a requirement is unclear, write your assumption in `docs/PROGRESS.md` and proceed. Stop and ask only for decisions that are costly to reverse.
