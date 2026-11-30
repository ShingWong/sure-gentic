# Handover — `sure-gentic` invariant spec

> From: sure-master hub · To: `sure-gentic` owner
> Project: `<sure-gentic checkout>`
> Brain: `sure-gentic` (`uuid a0563c4e-5ef9-41b1-a417-f03ba6ed59a6`,
> profile `long_term`, embed `lexical`)
> Wave: 2 · Status: handover

## Mission

Write the invariant spec for the provider-agnostic agent framework: skill/tool
contracts, provider normalization, streaming, the bounded tool loop, error
taxonomy, config injection, token/cost accounting, and the import contract.

## Brain-first

```js
tools.positronic_info({ dir: "<sure-gentic checkout>" })
tools.positronic_recall({ dir: "<sure-gentic checkout>", text: "provider agnostic skills tools streaming tool loop tokens config" })
tools.positronic_query({ dir: "<sure-gentic checkout>", objects: true })
```

If empty, say so and continue. Use only this brain.

## Research inputs

- `README.md`, `src/`, provider adapters, skills/tools, tests,
  `scripts/smoke/`, package exports, peer dependencies.
- Consumers: Positronic plugin chat, sure-benchmark, future agent hosts.
- Record which parts are browser-safe and which require Node.

## Required invariants (minimum)

IDs `SURE-GENTIC-*`:

1. Provider neutrality: the same skill/tool contract runs against every
   supported provider; provider-specific shapes do not leak into the contract.
2. Tool definitions are JSON-schema-safe and stable; unknown tools/arguments
   fail closed with a typed error.
3. The tool loop is bounded (`maxRounds`/budget), cancellable, and never spins
   forever on a provider that keeps requesting tools.
4. Streaming: deltas are ordered and idempotent; the final assembled message
   equals the concatenation of deltas for the same run.
5. Message normalization preserves role/content/tool-call structure; no silent
   truncation of content or tool results.
6. Errors are typed and mapped from provider errors; secrets/tokens are not
   logged or echoed.
7. Browser-safe path performs no fs/process/env access; configuration and
   credentials are injected by the host.
8. Token/cost accounting uses provider-reported usage; missing usage is marked
   unknown, never estimated as fact.
9. Configuration precedence and validation are explicit; invalid config fails
   before a provider call.
10. Import contract (ESM/CJS, peer deps) is documented and tested; optional
    providers are truly optional.
11. Determinism limits are stated: temperature/seed/provider behavior means
    output equality is not an invariant unless the provider supports it.

## Deliverables

1. `docs/INVARIANTS.md` using the hub template.
2. `spec/invariants.yaml` with machine-readable entries.
3. `docs/HANDOVER.md` — this handover plus “what I did”.
4. Hub report: enforced vs specified, evidence gaps, browser/Node boundary,
   consumer assumptions, open questions, files changed.

## Constraints

- No commit/push. No new runtime deps. No provider behavior changes in this pass.
- Do not claim token accounting without provider usage evidence.
- Use `example.com` and fake keys; no secrets/PII.
- `.positronic/` is initialized and ignored; do not delete it.

## Acceptance

- Tool-loop bounds and streaming assembly have evidence or explicit gaps.
- Provider-neutrality is demonstrated across at least two adapters.
- Every `hardened` claim links to real evidence.

---

## What I did

**Date:** 2026-11-30 · **Working tree:** `233e1c8` (`chore: correct SPDX
header to MIT (#10)`), with a pre-existing `.gitignore` edit for
`.positronic/` left untouched.

1. **Brain-first.** Queried only the `sure-gentic` brain with the explicit
   `dir`. `positronic_info` reported the brain and tiers; `positronic_recall`
   returned `{ results: [], total: 0 }`; `positronic_query` returned no objects.
   The brain is empty, so the spec was derived from the working tree. No
   `sure-master` brain was used.
2. **Read the implementation.** `src/types.ts`, `src/agent.ts`, `src/config.ts`,
   `src/tools/*`, all provider adapters, `src/skills/skill.ts`, tests, smoke
   scripts, `package.json`, tsconfigs, README, CI.
3. **Ran local evidence.** `npm test` passed 46/46. `npm pack --dry-run`
   triggered `prepare` (ESM + CJS + NodeNext builds and all three smoke
   scripts) and passed. Manual `require('./')` and `import('./dist/index.js')`
   both loaded the root. A local fake-HTTP-server run executed the same tool
   loop through `openai-compatible` and `fetch-compatible` (both returned
   `done`, `toolsUsed: ['echo_tool']`); this is two OpenAI-shaped adapters, not
   cross-family evidence. CI was not observed running.
4. **Wrote the spec** using `spec/templates/PART-SPEC.md`: 15 invariants,
   16 OPEN items, error taxonomy, bounds, failure matrix, security/licensing,
   compatibility, and a hardened-test plan.
5. **Kept claims honest.** No `hardened` entries. One `tested` entry
   (`SURE-GENTIC-009`); two `implemented` entries (`SURE-GENTIC-004`,
   `SURE-GENTIC-012`); the other twelve are `specified` with named gaps.

### Enforced vs specified

| Status | Count | IDs |
|---|---:|---|
| `hardened` | 0 | — |
| `tested` | 1 | 009 browser-safe process-hidden smoke |
| `implemented` | 2 | 004 loop bound/clamp/closing calls; 012 ESM/CJS root import (manual + pack) |
| `specified` | 12 | 001, 002, 003, 005, 006, 007, 008, 010, 011, 013, 014, 015 |

### Evidence gaps (highest value)

- **Provider neutrality is not enforced.** `anthropic.ts` and
  `google-aistudio.ts` ignore `options.tools`/`toolChoice`; there is no
  capability descriptor and no committed conformance fixture. A local
  2026-11-30 run did pass the same tool loop through `openai-compatible` and
  `fetch-compatible` against a fake HTTP server (both OpenAI-shaped), but the
  existing committed tool-loop test still uses a scripted `LLMProvider`; this
  is not cross-family evidence.
- **Tool-loop data loss.** `resp.toolCalls.slice(0, 4)` executes four calls but
  appends the assistant message with all tool calls; a provider returning more
  than four leaves unmatched `tool_calls`. `JSON.stringify(result).slice(0, 6000)`
  silently truncates tool results. Neither is tested.
- **Streaming is not tested and one adapter is incorrect.** There is no stream
  test. `openrouter.ts` decodes each network chunk independently, so split SSE
  lines and split UTF-8 sequences are dropped. OpenAI streaming passes raw
  `messages` and omits usage/tool calls.
- **No cancellation.** `CompletionOptions.timeoutMs` exists, but
  `runToolLoop` does not pass it and there is no `AbortSignal`. Tool handlers
  have no timeout.
- **Errors are prose.** No `errorCode`/`retryable`; redaction covers only
  `sk-`, `AIza`, and `ant-api` shapes; OpenRouter includes raw response text.
  Loop exhaustion returns `success: true` with a sentinel string.
- **Usage is partly wrong.** Anthropic coerces missing usage to zeros; Google
  providers return no usage; Mock reports synthetic zeros. `countTokens()` is
  `length/4` and is not accounting evidence.
- **Config is not validated.** `AI_PROVIDER` is ignored except for mock;
  provider selection falls back by priority; `GOOGLE_GEMINI_API_KEY` and
  `GOOGLE_API_KEY` disagree; invalid temperature parses to `NaN`.
- **Tool integrity.** `web_search` returns successful mock results after a
  live SerpAPI/Exa failure. A configured live backend should not be allowed to
  silently fabricate success.
- **Browser evidence is simulated.** `no-process.mjs` hides `process` in Node
  and still constructs all providers; there is no real browser bundle test, and
  `Buffer` is not hidden.

### Browser / Node boundary

Browser-safe today, with caveats:

- `FetchCompatibleProvider` (zero imports, `fetch` + `AbortController` only)
  with `Agent` and an explicitly injected provider; `loadConfig()`/`nodeEnv()`
  return `{}` when `process` is absent; the factory guards `process`.
- `configureBuiltinTools()` / `configureFiresearchTools()` inject keys without
  environment dependence; Firesearch secret keys are backend-only.

Node-only or Node-preferred:

- `OpenAIProvider`, `AnthropicProvider`, `GoogleAIStudioProvider`,
  `GoogleVertexProvider`, `OpenAICompatibleProvider` use dynamic SDK imports;
  constructing them in a browser bundle depends on the bundler resolving those
  packages. They are not part of the browser-safe path.
- `GoogleVertexProvider` writes `process.env.GOOGLE_API_BASE_URL` when
  `process` exists (guarded, not browser).
- `Agent` auto-registers `web_search`/Firesearch on construction; a browser
  host that does not want network tools must disable them or use a registry
  policy. `web_search` without a key returns synthetic results.
- `AbortSignal.timeout` is used in `getAvailableModels()` for OpenRouter/Google;
  older browser runtimes may not have it. Core `complete()` does not depend on
  it.
- Tool handlers run with host authority. There is no sandbox; a browser host
  must not register Node-only tools.

### Consumer assumptions

- Positronic plugin chat / sure-chatbot rely on the process-global
  `ToolRegistryService`, `listTools()` (alias of `getAll`), `getOpenAITools()`,
  `setToolActive()`, and `Agent.runToolLoop()`; builtins and Firesearch tools
  are auto-registered by `new Agent()`.
- `runToolLoop` consumers currently treat `success:true` as a final answer;
  sentinel strings on loop exhaustion can therefore be displayed as answers.
  The spec requires `success:false` + `LOOP_LIMIT` instead.
- Consumers that need token/cost facts must treat `usage === undefined` as
  unknown and must not use `countTokens()` (character/4 estimate) for billing.
- Consumers must install the optional SDK for the provider they select;
  importing the root does not make `openai`/Anthropic/Google SDKs mandatory.
- Multi-tenant hosts share the singleton registry and factory unless they
  clear/isolate them; tool keys and active tools can leak across tenants.
- Browser consumers should use `FetchCompatibleProvider` and inject keys; they
  must not use Firesearch secret keys or assume Node SDK providers work.

### Open questions

1. Do Anthropic/Google get real tool support, or fail closed with
   `UNSUPPORTED_CAPABILITY`? This decides whether provider neutrality is a
   shipped claim or a declared limitation.
2. Is the 6000-character tool-result cap and the four-call-per-turn limit
   intentional contracts, or should they be removed? If kept, what typed marker
   and configurable limit?
3. Should the tool registry be per-`Agent` rather than a process singleton for
   multi-tenant/browser isolation?
4. Is `seed`/provider-options pass-through in scope, or is output equality
   explicitly a provider concern only?
5. Which price table, if any, should `sure-benchmark` apply? This package must
   not invent cost.
6. Should typed errors be additive (`errorCode` alongside `error: string`) or a
   breaking object in 0.2/1.0?
7. Should the root expose a browser-only entrypoint, or is documenting
   `FetchCompatibleProvider` sufficient?
8. Does `AI_PROVIDER` override provider priority, or merely filter? Today it
   only opts into mock; changing this is a behavior change.

### Files changed

- `docs/INVARIANTS.md` — new (spec).
- `spec/invariants.yaml` — new (15 invariants + 16 open items).
- `docs/HANDOVER.md` — new (this file).

No source, test, package, lockfile, or provider behavior changes. No commit or
push. No new runtime dependencies. The pre-existing `.gitignore` edit was not
modified.

### Top 3 risks / gaps

1. **Cross-provider tool parity is absent.** Anthropic and Google silently
   ignore tools/toolChoice and collapse tool roles, so the same agent is not
   equivalent across providers; no conformance test catches it.
2. **The tool loop silently loses data.** More than four tool calls are
   partially executed with unmatched assistant `tool_calls`, and tool results
   are truncated at 6000 characters without a marker.
3. **The safety envelope is incomplete.** No cancellation/timeout through the
   loop, no typed error codes, incomplete secret redaction, and `web_search`
   fabricates successful mock results after a live backend failure.
