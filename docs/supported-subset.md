# speakUI Supported Subset — A2UI v1.0

This document pins the **A2UI v1.0** (`"version": "1.0"`) protocol subset supported by `speakUI`.

- **Specification reference**: [A2UI v1.0 Specification](https://a2ui.org/specification/v1.0-a2ui/) and [`a2ui-project/a2ui`](https://github.com/a2ui-project/a2ui)
- **Strict version policy**: Only `"version": "1.0"` envelopes are accepted. Legacy v0.9/v0.9.1 messages and fields are rejected with typed validation errors.

---

## 1. Wire Envelopes

Every message parsed or emitted by `@speakui/core` is a JSON object containing `"version": "1.0"` and exactly one operation key corresponding to its direction:

- **`agent_to_renderer`** (agent -> client):
  - `createSurface`
  - `updateComponents`
  - `updateDataModel`
  - `deleteSurface`
- **`renderer_to_agent`** (client -> agent):
  - `action`
  - `error`

> **Deferred from initial subset**: Bidirectional RPC messages (`callRendererFunction`, `callAgentFunction`, `rendererFunctionResponse`, `agentFunctionResponse`) are out of scope for the initial renderer and will fail cleanly as unsupported operation errors unless explicitly added in a future phase.

---

## 2. Agent-to-Renderer Messages (`agent_to_renderer`)

### `createSurface`

Initializes a UI surface in the client store.

- Required: `surfaceId` (string).
- Optional: `catalogId` (string), `sendDataModel` (boolean).
- **Single-message instantiation (v1.0)**: Optional embedded initial components and initial data model directly inside `createSurface` so simple surfaces can render from a single message without a follow-up `updateComponents`.
- **Strict v0.9 rejection**: Any `theme` field on `createSurface` is **explicitly rejected** as invalid in A2UI v1.0 (theming is owned by the host application).

### `updateComponents`

Adds or updates component definitions on an existing surface.

- Required: `surfaceId` (string), `components` (non-empty array of component definitions referencing trusted catalog component types).
- Rejects references to unknown surface IDs with a typed error without corrupting valid surfaces.

### `updateDataModel`

Inserts, replaces, or deletes data in a surface's reactive data model using RFC 6901 JSON Pointer paths.

- Required: `surfaceId` (string), `value` (any JSON value; `null` removes the target key).
- Optional: `path` (RFC 6901 JSON Pointer string, defaulting to `"/"` when omitted).

### `deleteSurface`

Removes an active surface and frees its component tree and data model.

- Required: `surfaceId` (string).

---

## 3. Renderer-to-Agent Messages (`renderer_to_agent`)

### `action`

Emitted when a user triggers an interactive component event after resolving any bound values against the surface data model.

- Required: `name`, `surfaceId`, `sourceComponentId`, `timestamp` (ISO 8601), `context` (object).
- Optional: `userMessage`, `metadata`.

### `error`

Emitted when the client encounters malformed input, schema validation failures, or runtime rendering errors.

- Required: `code`, `message`.
- Optional: `path` (RFC 6901 JSON Pointer), plus mutually exclusive `surfaceId` or `functionCallId`.

---

## 4. Dynamic Bindings & `@`-Prefixed Component Keys

A2UI v1.0 reserves the `@` prefix for dynamic bindings and component envelope keys to prevent collisions with component properties:

| Key / Form                         | Purpose                                                      | Notes                                                                                                                                            |
| ---------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{"@path": "<pointer>"}`           | Binds a property to a JSON Pointer in the surface data model | Unprefixed `path` bindings (v0.9) are rejected outside `ChildList` templates (`{ componentId, path }`); input components support two-way updates |
| `{"@call": "<fn>", "args": {...}}` | Evaluates an allowlisted catalog function dynamically        | Executed strictly via a static allowlist (`formatString`, `regex`, `@index`) in `@speakui/core`; never uses `eval` or `new Function`             |
| `@catalogId`                       | Component-level catalog identifier override                  | Enables multi-catalog mixing within one surface                                                                                                  |
| `@accessibility`                   | Component-level accessibility metadata                       | `{ label?, description?, live?: "off" \| "polite" \| "assertive", hidden? }` mapped to semantic ARIA attributes in `@speakui/react`              |
| `@metadata`                        | Supplemental component instance metadata                     | Preserved without rendering executable content                                                                                                   |
| `@checks`                          | Declarative validation rules on input components             | Array of `{ condition, message? }` rules evaluated before form submission/actions                                                                |

---

## 5. Security & Runtime Invariants

- **No code execution**: Agent payloads are pure data. Never use `dangerouslySetInnerHTML`, `eval`, or `new Function`.
- **URL allowlist**: Only `https:` and `mailto:` URLs are permitted for links and images; all other schemes (e.g., `javascript:`, `data:`) are rejected.
- **Resource bounds**: Enforce maximum message byte size, maximum component count, and maximum component tree / JSON nesting depth to prevent stack overflows and DoS.
- **Non-throwing processor**: Invalid messages return typed error diagnostics (and can emit `renderer_to_agent` `error` envelopes) while leaving existing valid surfaces intact.
- **Exact schema alignment**: Before implementing Phase 2 Zod schemas, verify exact property names against `specification/v1_0/json/agent_to_renderer.json` and `renderer_to_agent.json` in `a2ui-project/a2ui`.
