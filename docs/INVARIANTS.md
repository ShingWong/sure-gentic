# sure-gentic — invariant spec

> Status: **specified** (1 tested, 2 implemented, 12 specified; **no `hardened` claims**)
> Owner: `sure-gentic` owner (OpenCode subagent) · Version: 0.1.2 · License: MIT
> Depends on: `LLMProvider` / `Message` / tool contracts in this part; optional
> provider SDKs (`openai`, `@anthropic-ai/sdk`, `@google/generative-ai`)
> Consumers: Positronic plugin chat, sure-chatbot, sure-benchmark, future agent hosts
> Brain: `sure-gentic` (`positronic_* --dir <sure-gentic checkout>`)

**Evidence snapshot:** 2026-11-30. The project brain returned 0 results for
`positronic_info`, `positronic_recall`, and `positronic_query`; this spec was
derived from the working tree at `233e1c8` instead. Local evidence: `npm test`
passed 46/46; `npm pack --dry-run` invoked `prepare` (ESM + CJS + NodeNext
build and all three smoke scripts) and passed; manual `require('./')` and
`import('./dist/index.js')` passed. The GitHub CI workflow was **not observed
running** in this pass; statuses below are local, not a CI claim.

---

## 1. Purpose

`sure-gentic` is the provider-agnostic agent layer of the Sure stack: a small
TypeScript contract for `LLMProvider`, skills, tools, messages, streaming, and
the bounded tool loop. It is meant to let a host run the same skill/tool
definition against OpenAI, Anthropic, Google, an OpenAI-compatible endpoint, or
a mock provider without rewriting agent logic.

This document specifies both the contract that exists in 0.1.2 and the
stricter contract required for consumers to rely on it. Where the working tree
does not enforce a statement, the invariant is marked `specified` and the gap
is named; it is not described as already true.

## 2. Non-goals

`sure-gentic` must never become, without a new spec revision:

- an agent host, scheduler, queue, UI, storage engine, or credential vault;
- a provider SDK wrapper that claims feature parity where a provider does not
  support tools, tool results, multimodal input, streaming usage, or seeds;
- a token counter or billing system. `countTokens()` is a character-based
  estimate, not provider usage;
- a guarantee of reproducible model output. Temperature, provider routing, and
  model updates make output equality a provider property, not a framework one;
- a secret manager, PII store, telemetry pipeline, or log sink;
- a sandbox for tool handlers. Tool code runs with the host process's authority;
- a retry/backoff governor. Retries, rate limits, and spend caps belong to the
  host unless this spec later adds a bounded policy;
- a polyfill layer that makes Node-only providers work in a browser. The
  browser-safe provider is explicit (`FetchCompatibleProvider`);
- a place to absorb provider-specific wire shapes into `Message`,
  `CompletionOptions`, or `CompletionResponse`.

## 3. Owned state / forbidden state

| State | Owner | Notes |
|---|---|---|
| `LLMProvider` interface and `Message` / `ContentPart` / `ToolCall` shapes | this part | single normalization boundary; provider wire shapes stay private |
| `CompletionOptions`, `CompletionResponse`, `CompletionUsage` semantics | this part | usage presence is meaningful; absence means unknown |
| `ToolDefinition`, `ToolHandler`, `ToolContext`, registry operations | this part | registry is process-global; see isolation note below |
| `Agent.runToolLoop` bounds, ordering, and closing behavior | this part | `maxRounds`, per-turn tool limit, no implicit retries |
| Provider normalization and capability behavior | this part | adapters either honor an option or reject it |
| Error taxonomy and stable error codes | this part | prose strings are not a contract |
| Configuration precedence and validation | this part | env is a Node fallback, not a browser authority |
| Package exports, ESM/CJS shape, optional peer dependencies | this part | root import must not make an SDK mandatory |
| `ToolRegistryService` and `LLMProviderFactory` singleton instances | this part, but process-global | hosts with multiple tenants must clear/isolate explicitly |
| Provider model behavior, routing, token counts, price tables | provider / host | never invented here |
| Credentials, keystores, CORS, TLS, proxy, and egress policy | host | injected, never embedded in messages |
| Message/tool data persistence and retention | host | this part does not write storage |
| Browser DOM, extension permissions, and fetch policy | host | this part only uses `fetch` when asked |
| Deterministic model output | provider | not a framework invariant |

Forbidden state:

- provider-specific request/response objects in the public API;
- API keys, bearer tokens, or `X-API-Key` values in messages, returned errors,
  or logs;
- unguarded `fs`, `process`, `require`, `child_process`, `net`, or `tls` access
  on the browser-safe path;
- fabricated token usage, fabricated cost, or `countTokens()` presented as
  billing truth;
- silent truncation of message content, tool arguments, or tool results;
- silent omission of requested tool calls, or an assistant message with more
  `tool_calls` than matching tool results;
- unbounded provider/tool loops, unbounded retries, or an un-cancellable wait;
- live-backend failure reported as a successful synthetic/mock result.

## 4. Public contracts

| Contract | Version | Shape | Consumers |
|---|---|---|---|
| `LLMProvider` | 0.1 | `name`; `complete(messages, options?)`; optional `completeStream(messages, onChunk, options?)`; `countTokens(messages)`; `getAvailableModels()`; optional `validateConfig()` | agents, host chat, benchmark |
| `Message` / `ContentPart` / `ToolCall` | 0.1 | role `system｜user｜assistant｜tool`; string or ordered `text｜image_url｜file`; `toolCalls[]` and `toolCallId` | skills, tools, providers |
| `CompletionOptions` | 0.1 | model, temperature, maxTokens, topP, penalties, stop, tools, toolChoice, timeoutMs | agents, hosts |
| `CompletionResponse` | 0.1 | content, optional toolCalls, model, optional usage, finishReason, id, created | agents, hosts |
| `ToolDefinition` / `ToolHandler` / `ToolContext` | 0.1 | id, name, description, typed parameters, returns, category, isActive; handler receives validated params + context | tool authors, registry |
| `ToolRegistryService` | 0.1 | singleton `register`, `unregister`, `get`, `setToolActive`, `getActive`, `getAll`/`listTools`, `getToolsByCategory`, `execute`, `getToolSchemas`, `getOpenAITools`, `clear` | sure-chatbot `/api/tools`, agents |
| `Agent.run` / `Agent.runToolLoop` | 0.1 | `SkillResult`; loop adds `{ data: string, toolsUsed: string[] }` | chat hosts, benchmark |
| Package root | 0.1.2 | conditional `exports`: ESM `dist/index.js`, CJS `dist/cjs/index.js`; types `dist/cjs/index.d.ts` | all consumers |
| Environment configuration | 0.1 | `AI_PROVIDER`, `AI_MODEL`, `AI_TEMPERATURE`, provider keys, tool keys, `OLLAMA_BASE_URL` | Node hosts only |

### 4.1 Error taxonomy (target)

The current code returns prose strings and plain `Error`s. The stable taxonomy
below is the target; adding `errorCode` and `retryable` alongside the existing
`error: string` is additive and can ship in a 0.2 minor. Replacing the string
would be breaking.

| Code | Meaning | Retryable | Current behavior |
|---|---|---|---|
| `SURE_GENTIC_CONFIG_INVALID` | config fails validation before any provider call | no | not implemented; invalid env values pass through |
| `SURE_GENTIC_PROVIDER_UNAVAILABLE` | no provider selected/configured | no | plain `Error` in `Agent` constructor |
| `SURE_GENTIC_PEER_MISSING` | selected provider's optional SDK is absent | no | dynamic-import rejection, prose |
| `SURE_GENTIC_UNSUPPORTED_CAPABILITY` | provider cannot honor tools/stream/multimodal option | no | silently ignored by Anthropic/Google |
| `SURE_GENTIC_PROVIDER_HTTP` | provider returned a non-2xx response | maybe | prose with raw body in some adapters |
| `SURE_GENTIC_PROVIDER_RESPONSE_INVALID` | malformed provider payload | maybe | mostly silent coercion |
| `SURE_GENTIC_TOOL_NOT_FOUND` | unknown tool id/name | no | prose `Tool … not found` |
| `SURE_GENTIC_TOOL_NOT_ALLOWED` | tool exists but was not offered | no | prose result string, not a code |
| `SURE_GENTIC_TOOL_ARGUMENT_INVALID` | missing/wrong/undeclared argument | no | prose; undeclared args are ignored |
| `SURE_GENTIC_TOOL_LIMIT_EXCEEDED` | per-turn tool-call limit exceeded | no | excess calls silently dropped |
| `SURE_GENTIC_TOOL_BACKEND_UNAVAILABLE` | live tool backend failed | maybe | `web_search` fabricates mock success |
| `SURE_GENTIC_LOOP_LIMIT` | tool loop exhausted without a model answer | no | returns `success: true` with a sentinel string |
| `SURE_GENTIC_CANCELLED` | caller abort signal fired | no | no cancellation API |
| `SURE_GENTIC_TIMEOUT` | deadline exceeded | maybe | only some providers honor `timeoutMs` |
| `SURE_GENTIC_USAGE_UNKNOWN` | provider omitted usage; accounting is unknown | n/a | absent for Google; Anthropic coerces zeros |
| `SURE_GENTIC_STREAM_ASSEMBLY_MISMATCH` | final content ≠ concatenated deltas | no | no check |
| `SURE_GENTIC_MESSAGE_UNREPRESENTABLE` | provider cannot represent a message/tool shape | no | silently dropped/summarized |
| `SURE_GENTIC_SECRET_REDACTED` | marker only; never includes the secret | n/a | regex covers three key shapes |

Rules:

- A failure is never encoded as `success: true` with a sentinel answer. The
  current `(agent hit max rounds without answering)` and `(no answer …)` paths
  violate this and must become `success: false` + `LOOP_LIMIT`.
- `retryable` is advisory; this part does not retry automatically.
- Error messages contain no key, bearer token, query-string key, request body,
  or user content beyond a bounded, caller-safe summary.

### 4.2 Versioning rules (normative)

- Semantic versioning applies to `LLMProvider`, `Message`, `CompletionOptions`,
  `CompletionResponse`, `ToolDefinition`, `ToolRegistryService`, package
  exports, and the error codes.
- Additive fields (`signal`, `errorCode`, `retryable`, capability metadata,
  `seed`) may ship in a minor. Removing/renaming a field, changing a default,
  changing `skillResult.error` from string to object, or narrowing an accepted
  option is breaking.
- A provider that starts silently ignoring a previously honored option is a
  breaking behavior change even if TypeScript still compiles.
- Deprecation: one minor of notice plus a replacement note in this file and the
  changelog before removal.
- `1.0.0` requires the conformance suite in §10, a real browser test, and
  cancellation/error evidence. Until then, 0.x compatibility is best-effort.

## 5. Invariants

Status vocabulary: `proposed` → `specified` → `implemented` → `tested` →
`hardened` → `frozen`. `hardened` requires passing evidence that runs in CI.
No invariant below is `hardened`.

| ID | Statement | Type | Enforcement | Evidence | Status |
|---|---|---|---|---|---|
| `SURE-GENTIC-001` | Every registered provider accepts the same `Message[]`, `CompletionOptions`, and `OpenAIFunctionTool[]` contract. A provider that cannot honor `tools`, `toolChoice`, multimodal content, or streaming rejects with `SURE_GENTIC_UNSUPPORTED_CAPABILITY` before the network call; it never silently ignores the option. At least two independent adapter families pass the same tool-loop conformance fixture. | compat | type contract + per-adapter conformance fixture + explicit capability descriptor | `src/types.ts:78-85`; `src/agent.ts:61-155`; `src/providers/openai.ts:53-88`; `src/providers/fetch-compatible.ts:32-108`; local 2026-11-30: the same tool-loop fixture passed for `openai-compatible` and `fetch-compatible` against a local fake server (not committed, not CI); **gap:** `src/providers/anthropic.ts:23-52` and `src/providers/google-aistudio.ts:50-64` ignore tools/toolChoice; `src/tools/tooloop.test.ts` uses a scripted provider, not two real adapters | specified |
| `SURE-GENTIC-002` | `getOpenAITools()` / `getToolSchemas()` return JSON-safe, stable schemas: each active tool name matches `^[A-Za-z0-9_-]{1,64}$` and is unique; every property has a JSON Schema type in `{string,number,boolean,object,array}`; `required` names exist in `properties`; no `undefined`, function, symbol, bigint, cycle, or non-finite number is present; for an unchanged registry insertion sequence, `JSON.stringify` output is byte-identical. | compat | registration-time schema validator + serialization test + duplicate/name tests | `src/tools/registry.ts:86-132`; `src/tools/types.ts:1-18`; `src/tools/tooloop.test.ts:59-63` checks only property presence; `scripts/smoke/tool-name.mjs:1-20` uses one valid name | specified |
| `SURE-GENTIC-003` | Unknown tool names, tools not offered by the active/`allowedTools` set, missing required args, wrong types, disallowed enum values, and argument keys not declared in `ToolDefinition.parameters` never reach a handler. They return `success:false` with a stable `errorCode` and no handler side effects. Model-originated calls for non-offered tools are returned as typed tool results, never executed. | safety | registry preflight + validator strictness + negative tests | `src/tools/validator.ts:14-41` (iterates declared params only; extra keys are ignored); `src/tools/registry.ts:62-84` (prose errors); `src/agent.ts:88-110` (non-offered refusal); `src/tools/tooloop.test.ts:140-167` proves refusal but asserts prose, not a code | specified |
| `SURE-GENTIC-004` | For finite numeric input, `runToolLoop` resolves `maxRounds = clamp(input ?? 5, 1, 10)`, makes at most `ceil(maxRounds) + 2` provider calls (the rounds plus the declared closing attempts, ≤ 12), executes at most 4 tool calls per assistant turn, performs provider and tool calls sequentially, and returns on every path without an automatic retry beyond those closing attempts. Total provider calls never exceed 12, including for non-finite input. | resource | code-level bounds + loop-call-count tests at 1, 5, 10, and invalid inputs | `src/agent.ts:65` clamp; `:75-123` loop; `:129-149` closing calls; `src/tools/tooloop.test.ts:70-96` observes 2 calls for `maxRounds: 1`; no test for 0/11 clamp or the 4-call ceiling; **gap:** `NaN` bypasses the clamp (`NaN` comparisons are false) and yields 0 rounds plus closing attempts; 011 owns validation | implemented |
| `SURE-GENTIC-005` | `runToolLoop` accepts a caller `AbortSignal`; aborting it stops further provider/tool calls, aborts the in-flight provider request and any cancellable tool handler, and returns `{success:false, errorCode:'CANCELLED'}` within 250 ms (or immediately after a non-cancellable synchronous handler yields). `timeoutMs` maps to `TIMEOUT`. No unhandled rejection remains. | safety | signal plumbing through `CompletionOptions` and tool context + timeout tests + unhandled-rejection test | `src/types.ts:47-60` has `timeoutMs` but no `signal`; only `src/providers/fetch-compatible.ts:58-78` implements a fetch timeout; `src/providers/openai.ts:56-68` and `src/providers/anthropic.ts:31-39` pass `timeout`, but `src/agent.ts:76-81` and `:129-135` omit it; no cancellation test | specified |
| `SURE-GENTIC-006` | For a `completeStream` run, `onChunk` is called once per provider text delta, synchronously, in wire order, and never after the promise settles. Returned `content` is exactly the concatenation of every chunk from that run (UTF-16 code-unit equality), and the cumulative text is a prefix of the final content. Assembly buffers arbitrary transport chunk boundaries, including SSE lines and multi-byte UTF-8 split anywhere; no delta is dropped, duplicated, reordered, or re-emitted. Final `finishReason`/`usage`/`toolCalls` are provider-reported or absent, never synthesized. | compat | per-provider stream fixture + split-at-every-byte SSE test + assembly equality test | `src/providers/openai.ts:90-121`, `openai-compatible.ts:105-131`, `anthropic.ts:54-103`, `google-aistudio.ts:66-81`, `google-vertex.ts:70-84`, `mock.ts:42-58` append and emit text; **gap:** `src/providers/openrouter.ts:104-115` decodes each network chunk independently without SSE/UTF-8 buffering; OpenAI stream uses raw `messages` and omits usage/tool calls; no stream tests exist | specified |
| `SURE-GENTIC-007` | Adapter wiring preserves role, content-part order, and tool structure: `system`→system/systemInstruction, `user`→user, `assistant`→assistant/model, `tool`→tool result with matching `toolCallId`, and assistant `toolCalls` keep id/name/arguments. No content or tool result is truncated, summarized, or replaced without an explicit documented marker plus `SURE_GENTIC_MESSAGE_UNREPRESENTABLE`. Multiple system messages are preserved in order or rejected, never silently dropped. | compat | per-adapter message fixtures + round-trip tests + negative truncation tests | OpenAI family preserves structure (`src/providers/openai.ts:17-33`, `openai-compatible.ts:17-33`, `openrouter.ts:7-23`); **gaps:** `src/providers/anthropic.ts:26-29` keeps only the first system message and maps every non-assistant role to `user`; `google-aistudio.ts:41-47` does the same and converts system parts to `[system]`; `src/agent.ts:106` silently caps every tool result at 6000 UTF-16 units; `google-vertex.ts:46-53` same role collapse | specified |
| `SURE-GENTIC-008` | Every public failure exposes a stable machine-readable `errorCode` from §4.1, a boolean `retryable`, and a sanitized message. Provider/SDK/HTTP errors are mapped without copying request headers or bodies. No API key, bearer token, `X-API-Key`, `api_key` query value, or key-like string appears in returned errors, logs, or `JSON.stringify` output. A loop that cannot produce text returns `success:false` + `LOOP_LIMIT`, never a successful sentinel answer. | security | error mapper + redaction property tests + sentinel-removal tests | `src/agent.ts:38-42`, `:150-154` and `src/tools/registry.ts:79-83` redact only three regex shapes; providers throw plain `Error` (e.g. `src/providers/openrouter.ts:72-75` includes raw response text); `src/agent.ts:143-148` returns `success:true` with sentinel strings; no error-code or redaction tests | specified |
| `SURE-GENTIC-009` | The browser-safe path (`FetchCompatibleProvider` + `Agent` with an injected provider and injected tool config, including package-root import) performs no unguarded access to `process`, `Buffer`, `require`, `fs`, `path`, `child_process`, `net`, `tls`, `worker_threads`, `eval`, or `new Function`. Credentials and base URLs are constructor-injected; env is read only through guarded `nodeEnv()`; no secret backend key is required in a browser example. Node-only SDK imports do not execute at package import time. | security | static grep gate + process-hidden smoke + real browser bundle test (required before `tested`→`hardened`) | `src/providers/fetch-compatible.ts` has zero imports; `src/config.ts:11-13` guards `process`; `src/providers/factory.ts:46-48` guards `process`; `scripts/smoke/no-process.mjs:1-55` imports the built root under hidden `process`, constructs all providers, runs the loop; `npm run build` executes it; **caveat:** Node with hidden `process`, not a browser bundle, and `Buffer` is not hidden | tested |
| `SURE-GENTIC-010` | `CompletionResponse.usage` is present iff the provider response contained token counts; values are copied without estimation (including zero only if reported). If usage is absent, `usage` is `undefined` and cost/token facts are `unknown`; they are never derived from `countTokens()` or character length. `countTokens()` is documented as an estimate and never used for accounting. No cost is claimed unless a host applies a versioned price table. | compat | per-provider usage fixture + absent-usage tests + no-estimate assertion | OpenAI/OpenAI-compatible/fetch/OpenRouter map usage conditionally (`src/providers/openai.ts:79-83`, `openai-compatible.ts:95-99`, `fetch-compatible.ts:98-104`, `openrouter.ts:82`); **gaps:** `src/providers/anthropic.ts:44-48` and `:99` coerce missing usage to zeros; Google providers return no usage (`google-aistudio.ts:62-64`, `google-vertex.ts:66-68`); `mock.ts:16-37` reports synthetic zeros; all `countTokens` are `length/4` (`openai.ts:123-125`); no tests | specified |
| `SURE-GENTIC-011` | Configuration precedence is fixed and applied once before the first provider call: (1) explicit host-injected options, (2) explicit `Agent`/provider options, (3) documented environment variables, (4) defaults. An explicit invalid value fails with `CONFIG_INVALID`; it never falls back to a default. `AI_PROVIDER` selects that provider or fails; it does not silently select by priority. `AI_TEMPERATURE` parses to a finite number in `[0,2]`, `AI_MODEL` is non-empty, `maxRounds` is an integer in `[1,10]`, and base URLs are absolute `http(s)`. Key names are consistent between `loadConfig()` and the factory. | safety | validation at config load + precedence tests + invalid-value tests | `src/config.ts:15-23` has no validation; `src/providers/factory.ts:46-95` ignores `AI_PROVIDER` except for mock and falls back by priority; `getProvider(name)` falls back when the requested name is absent (`factory.ts:28-35`); `loadConfig` reads `GOOGLE_GEMINI_API_KEY` while the factory reads `GOOGLE_API_KEY`; `factory.test.ts` covers only mock/none | specified |
| `SURE-GENTIC-012` | The package root resolves under both `import` and `require` on Node >=20 via `package.json.exports`, with matching type declarations; no consumer deep import is required. ESM output uses explicit `.js` relative specifiers and contains no `require`; CJS output is marked `"type":"commonjs"` and loads with `require()`. The packed tarball contains `dist` and excludes tests, `src`, and secrets. | compat | packed-tarball CI job + ESM/CJS smoke + export-map check | `package.json:10-17`; `tsconfig*.json`; `dist/cjs/package.json` is `{"type":"commonjs"}`; `scripts/smoke/node-import.mjs:1-21` imports `dist/node`; `npm pack --dry-run` includes `dist`, excludes `src`/tests; manual `require('./')` and `import('./dist/index.js')` passed 2026-11-30; **CJS is not exercised in CI and type resolution was not tested** | implemented |
| `SURE-GENTIC-013` | Importing the package root and using an unrelated provider never requires an optional peer SDK. If a selected provider's SDK is absent, that provider fails with `SURE_GENTIC_PEER_MISSING` and a sanitized install instruction, with no unhandled promise rejection. The SDK is loaded only inside the selected provider's construction/use path. | compat | peer-missing fixture per SDK + unhandled-rejection listener + root-import test | `package.json:24-39` marks all three peers optional; `openai.ts:43-47` and `anthropic.ts:13-17` create `clientReady` promises with no `catch`; `openai-compatible.ts:54-64`, `google-aistudio.ts:28-36`, `google-vertex.ts:31-41` catch and throw prose; no missing-SDK tests | specified |
| `SURE-GENTIC-014` | The framework does not guarantee equal model output for equal input. Only framework transforms are deterministic: registry schema order for a fixed insertion sequence, message wiring for a fixed input and provider version, and loop bounds. Model text, tool-call choice, provider-assigned ids, streaming segmentation, time, and network results are not. `CompletionOptions` has no seed; adding one is additive. Random fallback ids are not reproducible identifiers and callers needing stable ids must supply them. | determinism | documentation + seed capability decision + tests for deterministic transforms only | `src/types.ts:47-60` has no seed; `src/providers/openrouter.ts:86` uses `Math.random` for a fallback tool-call id; `src/providers/mock.ts:72` uses `Math.random`; `src/tools/builtin.ts:176-185` reads the clock; no determinism tests | specified |
| `SURE-GENTIC-015` | When a live tool backend is configured and fails, the tool returns `success:false` with `TOOL_BACKEND_UNAVAILABLE` (or a backend-specific code) and a sanitized cause. Synthetic/mock results are returned only when no live backend is configured and the caller explicitly opts into mock mode. A live failure is never reported as a successful result. | safety | backend-failure fixtures + explicit mock opt-in + result-integrity test | `src/tools/builtin.ts:69-99` falls through SerpAPI → Exa → mock and returns success; `src/tools/builtin.test.ts:118-128` asserts mock success after Exa HTTP 500; README:249 documents “SerpAPI → Exa → mock”, but code also mocks on failure; no `allowMock` flag | specified |

### 5.1 Invariant detail — loop budget and closing behavior

```yaml
id: SURE-GENTIC-004
statement: >
  For finite numeric input, maxRounds is clamped to 1..10 (default 5). The
  loop makes at most ceil(maxRounds) + 2 provider calls: the rounds plus at
  most two no-tools closing attempts, never more than 12. It executes at most
  four tool calls per assistant turn, serially. It does not retry a provider
  call automatically beyond those two closing attempts. Every path returns
  within that budget. Total provider calls never exceed 12, including for
  non-finite input.
type: resource
enforcement:
  - code-level bounds in src/agent.ts
  - call-count tests for 1, 5, 10, 0, 11
evidence:
  - src/agent.ts:65
  - src/agent.ts:75-123
  - src/agent.ts:129-149
  - src/tools/tooloop.test.ts:70-96
status: implemented
failure: SURE_GENTIC_LOOP_LIMIT (must also be success:false under SURE-GENTIC-008)
```

### 5.2 Invariant detail — stream assembly

```yaml
id: SURE-GENTIC-006
statement: >
  For one completeStream run, the returned content is the exact UTF-16
  concatenation of every string passed to onChunk, in order, exactly once.
  The assembler tolerates arbitrary transport chunk boundaries, including
  split SSE lines and split multi-byte UTF-8 sequences.
type: compat
enforcement:
  - provider stream fixtures with split-at-every-byte transport
  - assert content === chunks.join('') for every adapter
  - assert no callback after resolution
evidence:
  - src/providers/openai.ts:90-121
  - src/providers/anthropic.ts:54-103
  - src/providers/openrouter.ts:93-118
  - (no stream test currently exists)
status: specified
failure: SURE_GENTIC_STREAM_ASSEMBLY_MISMATCH
```

## 6. Bounds and concurrency

| Resource | Current bound | Contract / gap |
|---|---|---|
| Agent rounds | `maxRounds` clamped to 1..10 (default 5) | fixed; test covers only `maxRounds=1` |
| Provider calls per loop | at most `maxRounds + 2` | implemented; no test at 10 or invalid values |
| Tool calls per assistant turn | at most 4 executed | **gap:** `resp.toolCalls.slice(0, 4)` executes four but appends the assistant message with all calls; >4 leaves unmatched `tool_calls` |
| Tool result size | 6000 UTF-16 units per result | **gap:** silent `.slice(0, 6000)`; no marker, typed error, or configurable limit |
| Tool execution time | unbounded | **gap:** no per-tool timeout or cancellation |
| Provider call time | per-provider only | `timeoutMs` exists but `runToolLoop` does not pass it; OpenRouter/Google have no default request timeout |
| Message/schema/arg size | unbounded by the framework | host/provider limits only; no framework byte cap |
| Registry size | unbounded `Map` | host must manage; duplicate ids overwrite, duplicate names allowed |
| Streaming chunks | unbounded, callback-synchronous | no backpressure contract; callback must not throw |
| Concurrency | loop calls are sequential | external callers can invoke concurrently; singleton registry/factory are shared mutable state |
| Retries | none beyond two closing attempts | no backoff, jitter, or rate-limit governor |

Reentrancy and isolation:

- `ToolRegistryService` and `LLMProviderFactory` are process-global singletons.
  Two agents in one process share tools and provider registrations. Multi-tenant
  hosts must clear or isolate them; this is not enforced by the library.
- `runToolLoop` copies the caller's `messages` array (`[...messages]`) but pushes
  provider-returned objects; callers must not mutate messages concurrently.
- Streaming callbacks run on the provider's async iteration; a throwing
  `onChunk` rejects the stream and leaves the provider stream un-drained unless
  the adapter aborts it. No adapter currently aborts on callback failure.

## 7. Failure and degradation

| Condition | Required behavior | Current behavior / gap |
|---|---|---|
| No provider configured | `PROVIDER_UNAVAILABLE` before any call | plain `Error` from `Agent` constructor |
| Optional SDK missing | `PEER_MISSING`, other providers unaffected | dynamic-import rejection; OpenAI/Anthropic `clientReady` can reject unhandled |
| Provider HTTP non-2xx | `PROVIDER_HTTP` with status and sanitized body | prose; OpenRouter includes raw response text |
| Provider returns malformed JSON/tool args | `PROVIDER_RESPONSE_INVALID` or `TOOL_ARGUMENT_INVALID` | `safeParseArgs` silently returns `{}`; validator may then reject missing required arg |
| Provider ignores tools | `UNSUPPORTED_CAPABILITY` | Anthropic/Google silently return text |
| Tool not found/not offered | typed refusal, no handler | prose result; non-offered refusal is sent back to model |
| Tool argument invalid/unknown | typed refusal, no handler | known params validated; extra keys ignored; `object` accepts arrays; `number` accepts `Infinity` |
| Live tool backend fails | `TOOL_BACKEND_UNAVAILABLE`; no fake success | `web_search` returns mock success; Firesearch throws prose |
| Loop exhausts rounds | `success:false` + `LOOP_LIMIT` | `success:true` with sentinel string |
| Caller aborts | `CANCELLED`, no further calls | no signal |
| Deadline exceeded | `TIMEOUT` | only fetch/openai/anthropic per-call; loop omits `timeoutMs` |
| Usage absent | `usage: undefined`, accounting unknown | Anthropic zeros; Google absent; `countTokens` estimate |
| Streaming unsupported | method absent; caller feature-detects | optional method; no capability flag |
| Stream transport splits lines/UTF-8 | buffer until a complete event | OpenRouter drops partial lines; no test |
| Message shape unsupported | typed `MESSAGE_UNREPRESENTABLE` | Anthropic/Google collapse/drop; file placeholders are prose |

No silent fallback may violate an invariant. The one current exception,
`web_search`'s mock-on-failure, is tracked as `SURE-GENTIC-015` and
`OPEN-SURE-GENTIC-015`.

## 8. Security, privacy, data classes, licensing

Data classes:

- message content and attachments (may contain PII, secrets, or regulated data);
- tool names, arguments, and results (may contain PII and retrieved content);
- provider API keys, bearer tokens, Firesearch secret/access keys, SerpAPI/Exa keys;
- provider response metadata (ids, usage, finish reason);
- no persistence or telemetry is implemented by this package.

Controls required:

- credentials are injected by the host; env reading is a Node fallback only;
- secret values never appear in `Message`, `SkillResult.error`, thrown errors,
  logs, or serialized tool results;
- the Firesearch secret key is backend-to-backend only; browser code must use a
  scoped access key, never the secret;
- SerpAPI places its key in the URL query; access logs must be restricted; this
  is a known limitation, not a recommendation;
- No PII or real keys in tests or docs. This spec uses `example.com`, `x.test`,
  and fake values such as `fake-key` / `sk-EXAMPLE…`; it contains no live secret.
- TLS, CORS, proxy, and egress policy are host responsibilities. The
  `FetchCompatibleProvider` sends credentials to the configured `baseURL`; the
  host must validate that URL.

Licensing: MIT. Peer SDKs retain their own licenses; the tarball currently ships
no third-party notices file. This is an open item (`OPEN-SURE-GENTIC-012`).

## 9. Compatibility and migration

- Package: `@shing.wong/sure-gentic` 0.1.2, Node `>=20`, `type: module`.
- Public exports are the root only (`exports["."]`). Deep imports are not a
  contract; consumers must import the root.
- ESM: `dist/index.js`; CJS: `dist/cjs/index.js` with
  `dist/cjs/package.json` `{"type":"commonjs"}`; NodeNext check: `dist/node`.
- 0.x rules: additive fields and new optional methods are minor; changed
  defaults, removed methods, narrowed options, or changed `SkillResult.error`
  shape will be treated as breaking even under 0.x.
- Migration path for typed errors: add `errorCode`/`retryable` first; keep
  `error: string` for at least one minor; then consider an object in 1.0.
- Migration path for capabilities: add an optional `capabilities` descriptor;
  adapters that cannot honor tools continue to work for text calls but fail
  closed when tools are requested.
- Migration path for cancellation: add optional `signal` and `timeoutMs` to
  `CompletionOptions`/loop options; callers not setting them see no change.
- Rollback: no data migrations or persisted schema exist in this package.

## 10. Test plan

Required for `hardened` (none are currently complete):

1. **Unit**
   - schema JSON serialization, name regex, duplicate names/ids, `required`
     subset, non-finite numbers, circular args;
   - validator rejects extra keys, arrays-for-object, `Infinity`, enums;
   - config precedence and every invalid value (`NaN`, negative temperature,
     empty model, bad URL, unknown `AI_PROVIDER`, `maxRounds` 0/11);
   - redaction of all key shapes in thrown errors and logs;
   - per-provider usage presence/absence;
   - loop call counts for 1, 5, 10, and invalid rounds; >4 tool calls.
2. **Property**
   - arbitrary delta sequences: `content === chunks.join('')`;
   - arbitrary message parts round-trip or fail typed;
   - JSON-serializable tool definitions for arbitrary valid `ToolDefinition`s.
3. **Integration**
   - fake HTTP server for `fetch-compatible`, `openai-compatible`, `openrouter`;
     same tool fixture through at least two adapters;
   - packed tarball: ESM `import` and CJS `require` of the package root;
   - missing optional peer per SDK, with an `unhandledRejection` listener.
4. **Browser**
   - bundle the root for a browser target with `process`, `Buffer`, `fs`,
     `require` absent; construct `FetchCompatibleProvider`, run a fake fetch,
     call `runToolLoop`; assert no Node globals are touched. Playwright or
     equivalent; this is required before claiming a real browser guarantee.
5. **Performance**
   - no growth beyond declared bounds; 1000 rounds are rejected by clamp; large
     tool results are refused/marked, not silently truncated.
6. **Adversarial/negative**
   - provider returns 100 tool calls; tool names with dots/slashes/spaces;
     tool args with `__proto__`/cycles; provider error body echoes a key; SSE
     split at every byte; aborted fetch; malformed usage; missing SDK.

A skipped test is not a pass. CI must show pass/fail counts; the current CI
workflow runs `typecheck`, `build` (including smoke), and `test`.

## 11. OPEN items

| ID | Question | Owner | Due |
|---|---|---|---|
| `OPEN-SURE-GENTIC-001` | Do Anthropic and Google get real tool/tool-result support, or an explicit `UNSUPPORTED_CAPABILITY` descriptor? Product scope decision needed. | owner + consumers | before 0.2 |
| `OPEN-SURE-GENTIC-002` | Add a tool-schema validator (names, uniqueness, JSON serializability, `required` subset) and enforce at registration. | owner | next pass |
| `OPEN-SURE-GENTIC-003` | Reject undeclared arguments and non-finite numbers; decide whether `object` may accept arrays; publish stable tool error codes. | owner | next pass |
| `OPEN-SURE-GENTIC-004` | Remove silent `slice(0, 4)` tool-call drop and `slice(0, 6000)` result truncation; choose explicit limits and typed markers. | owner | next pass |
| `OPEN-SURE-GENTIC-005` | Add `AbortSignal`/deadline plumbing through `runToolLoop`, providers, and tool handlers; test no unhandled rejection. | owner | before 0.2 |
| `OPEN-SURE-GENTIC-006` | Buffer SSE lines and UTF-8 across network chunks; add stream assembly tests for every adapter; decide stream tool-call/usage support. | owner | next pass |
| `OPEN-SURE-GENTIC-007` | Implement role/tool preservation for Anthropic/Google or fail closed; preserve multiple system messages; make file placeholders typed. | owner | before 0.2 |
| `OPEN-SURE-GENTIC-008` | Introduce `SureGenticError`/`errorCode`/`retryable`; broaden redaction to bearer/header/query keys; stop returning sentinel success. | owner | before 0.2 |
| `OPEN-SURE-GENTIC-009` | Run a real browser bundle test; decide whether the root should expose a browser-only entrypoint; document Node-only providers. | owner | before hardened |
| `OPEN-SURE-GENTIC-010` | Map Google usage if the SDK exposes it; define unknown-usage behavior; decide whether a cost/price table is in scope. | owner + sure-benchmark | before 0.2 |
| `OPEN-SURE-GENTIC-011` | Define config object injection and precedence; honor `AI_PROVIDER`; reconcile `GOOGLE_GEMINI_API_KEY` vs `GOOGLE_API_KEY`; validate before provider construction. | owner | next pass |
| `OPEN-SURE-GENTIC-012` | Add CJS/package-exports CI smoke and third-party notices for peer SDKs. | owner | before 0.2 |
| `OPEN-SURE-GENTIC-013` | Make missing optional peers fail typed and avoid unhandled rejections; test with SDKs uninstalled. | owner | next pass |
| `OPEN-SURE-GENTIC-014` | Decide whether to add `seed`/provider options pass-through; make random fallback ids injectable or remove them. | owner + consumers | before 0.2 |
| `OPEN-SURE-GENTIC-015` | Remove mock-on-live-failure in `web_search` or require explicit `allowMock`; update the test that currently asserts the fallback. | owner | next pass |
| `OPEN-SURE-GENTIC-016` | Decide registry isolation model (process singleton vs per-Agent) for multi-tenant and browser hosts. | owner + consumers | before 1.0 |

## 12. Change log

| Date | Change | Version |
|---|---|---|
| 2026-11-30 | Initial invariant spec; 15 invariants, 16 OPEN items; no code changes. | 0.1.0 |
