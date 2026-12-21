// Keeps the first three examples in docs/examples.md honest: each test mirrors one
// example and checks the results and event orders the page shows.
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { SemanticRegistry } from "../src/registry.js";
import type { RuntimeEvent } from "../src/types.js";

function track(registry: SemanticRegistry): RuntimeEvent[] {
  const events: RuntimeEvent[] = [];
  registry.bus.subscribe((event) => events.push(event));
  return events;
}

describe("docs example: guardrails", () => {
  let registry: SemanticRegistry;
  let events: RuntimeEvent[];
  let handlerRuns: number;

  beforeEach(() => {
    registry = new SemanticRegistry();
    handlerRuns = 0;
    registry.registerEntity({
      id: "project_42",
      type: "project",
      metadata: { name: "Billing API", env: "production" },
    });
    registry.registerAction({
      id: "delete_project",
      intent: "mutation",
      deterministic: true,
      description: "Permanently delete a project and its data.",
      inputSchema: z.object({ projectId: z.string() }),
    });
    registry.bindAction("delete_project", async (_ctx, input) => {
      handlerRuns++;
      return { deleted: (input as { projectId: string }).projectId };
    });
    events = track(registry);
  });

  it("denies a viewer agent without running the handler", async () => {
    const result = await registry.executeAction(
      "delete_project",
      { actor: "agent", roles: ["viewer"] },
      { projectId: "project_42" },
    );
    expect(result).toEqual({
      ok: false,
      code: "policy_denied",
      message: "Agents cannot execute mutation actions without the admin role.",
    });
    expect(events.map((e) => e.type)).toEqual([
      "action:attempt",
      "policy:evaluated",
      "policy:denied",
      "action:result",
    ]);
    expect(handlerRuns).toBe(0);
  });

  it("lets the human owner delete", async () => {
    const result = await registry.executeAction(
      "delete_project",
      { actor: "human", roles: ["owner"] },
      { projectId: "project_42" },
    );
    expect(result).toEqual({ ok: true, data: { deleted: "project_42" } });
    expect(events.map((e) => e.type)).toEqual([
      "action:attempt",
      "policy:evaluated",
      "action:executed",
      "action:result",
    ]);
  });
});

describe("docs example: self-correcting agent", () => {
  let registry: SemanticRegistry;

  beforeEach(() => {
    registry = new SemanticRegistry();
    registry.registerAction({
      id: "search_orders",
      intent: "query",
      deterministic: true,
      description: "Find orders by status.",
      inputSchema: z.object({
        status: z.enum(["pending", "shipped", "delivered"]),
        limit: z.number().int().min(1).max(50).default(10),
      }),
    });
    registry.bindAction("search_orders", async (_ctx, input) => {
      const { status, limit } = input as { status: string; limit: number };
      return { status, limit, orders: [] };
    });
  });

  it("publishes the JSON Schema shown in the docs", () => {
    expect(registry.getAction("search_orders")?.inputJsonSchema).toEqual({
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "shipped", "delivered"] },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
      required: ["status"],
      additionalProperties: false,
      $schema: "http://json-schema.org/draft-07/schema#",
    });
  });

  it("returns invalid_input with readable issues, then succeeds on retry", async () => {
    const ctx = { actor: "agent" as const, roles: [] };
    const bad = await registry.executeAction("search_orders", ctx, {
      status: "sent",
      limit: "20",
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.code).toBe("invalid_input");
    const issues = JSON.parse(bad.message) as { path: string[]; message: string }[];
    expect(issues.map((i) => i.path.join("."))).toEqual(["status", "limit"]);
    expect(issues[0]?.message).toContain("Expected 'pending' | 'shipped' | 'delivered'");
    expect(issues[1]?.message).toBe("Expected number, received string");

    const good = await registry.executeAction("search_orders", ctx, {
      status: "shipped",
      limit: 20,
    });
    expect(good).toEqual({ ok: true, data: { status: "shipped", limit: 20, orders: [] } });
  });

  it("applies the Zod default before the handler", async () => {
    const result = await registry.executeAction(
      "search_orders",
      { actor: "agent", roles: [] },
      { status: "pending" },
    );
    expect(result).toEqual({ ok: true, data: { status: "pending", limit: 10, orders: [] } });
  });
});

describe("docs example: tests that survive a redesign", () => {
  it("rejects malformed input before the handler", async () => {
    const registry = new SemanticRegistry();
    registry.registerAction({
      id: "delete_project",
      intent: "mutation",
      inputSchema: z.object({ projectId: z.string() }),
    });
    registry.bindAction("delete_project", async () => {
      throw new Error("handler should not run");
    });
    const result = await registry.executeAction(
      "delete_project",
      { actor: "human", roles: ["owner"] },
      { projectId: 42 },
    );
    expect(result).toMatchObject({ ok: false, code: "invalid_input" });
  });
});
