# Synqel Protocol — roadmap

This file tracks **planned** work for the **open protocol and reference implementation** in this repository. It is informational, not a contractual commitment. For process (RFCs, breaking changes), see [CONTRIBUTING.md](./CONTRIBUTING.md).

Items are ordered by priority inside each horizon. Security issues are not listed here: report them privately as described in [SECURITY.md](./SECURITY.md).

## Near term (next patch / minor)

- **React hook regression test.** `useSemanticRuntime` shipped with a render loop that no test caught, because the SDK suite has no DOM. Add a mounted-component test (happy-dom or jsdom) for `useSemanticRuntime` and `useSemanticEvents`.
- **Custom policy rules inside `executeAction`.** Today `executeAction` only applies the default rule, and custom rules need a wrapper (see `docs/policy.md`) that does not emit `policy:denied`. Accept rules at registry level, for example `new SemanticRegistry({ rules })` or `registry.addPolicyRule(rule)`, so every transport (React, HTTP, MCP) enforces the same chain and emits the same events.
- **Structured validation errors.** `invalid_input` returns the Zod error as a JSON string in `message`. Add an `issues: { path, message }[]` field to `ExecuteActionFailure` so agents do not have to parse a string to self-correct.
- **Expand `@synqel/mcp` tests** as the MCP SDK surface evolves (error paths, JSON Schema edge cases for tool inputs).
- **Docs site warnings.** `next build` reports three Turbopack "dynamic filesystem access traces the whole project" warnings from `apps/web/lib/docs-content.ts`. Narrow the `fs` paths so the trace only includes `docs/`.
- **Security headers for the site.** `apps/web/next.config.ts` sets none. Add a Content-Security-Policy, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` through `headers()`.

## Medium term

- **`zod` 4 support.** The `zod` 3 line has an open memory-exhaustion advisory fixed only in `zod` ≥ 4.6.6, and `zod` 4 ships `z.toJSONSchema`, which would let the SDK drop `zod-to-json-schema`. Widen the peer range to `^3.25.28 || ^4`, or move to `zod` 4 in a minor release with migration notes.
- **Workflow runtime.** `WorkflowDefinition` is a list of step ids, and the `workflow:started`, `workflow:step`, `workflow:completed` and `workflow:failed` events are typed but never emitted. Add `startWorkflow` / step tracking that emits them, or mark them as reserved in `docs/events.md`. Same for the `intent:*` events.
- **Per-registry React provider.** The hooks always read the global registry. A `<SemanticRegistryProvider registry={...}>` would make multi-tenant apps and isolated tests possible without the singleton.
- **Action metadata for risk.** Let actions declare `destructive`, `requiresConfirmation` or a risk level, so agents and policy rules can treat "delete project" differently from "rename project" without listing ids.
- Protocol **v0.2** milestones: collect feedback from integrations, tighten snapshot envelope evolution rules, and publish migration notes in [CHANGELOG.md](./CHANGELOG.md).
- More examples: real app snippets (Next.js route handlers, MCP host configuration for Claude Desktop and Cursor) without bloating the SDK dependency tree.

## Later

- **Audit export.** A small helper that turns bus events into records (`sessionId`, actor, action, decision, result, timestamp) ready for a database or log drain. Events carry no timestamp today.
- **Snapshot diffs.** Let agents ask "what changed since `registryVersion` N" instead of re-reading the whole snapshot.
- **Remote MCP transport** (Streamable HTTP) alongside stdio, with authentication guidance.

## Out of scope here

- **Layer 4 — Platform** (hosted registry, org features, billing) lives in a separate product repository, not in this open-spec monorepo.
