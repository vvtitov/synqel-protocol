import { describe, it, expect, beforeEach } from "vitest";
import { SemanticRegistry } from "../src/registry.js";
import {
  createSnapshotEnvelope,
  serializeSnapshotEnvelope,
  synqelSnapshotJsonResponse,
} from "../src/snapshot.js";

describe("snapshot envelope", () => {
  let registry: SemanticRegistry;

  beforeEach(() => {
    registry = new SemanticRegistry();
  });

  it("includes format, registryVersion, and snapshot", () => {
    registry.registerEntity({ id: "e", type: "widget" });
    const env = createSnapshotEnvelope(registry);
    expect(env.format).toBe("synqel.snapshot.v1");
    expect(env.registryVersion).toBeGreaterThan(0);
    expect(env.snapshot.entities).toHaveLength(1);
  });

  it("serializes to JSON", () => {
    registry.registerAction({ id: "a", intent: "query" });
    const raw = serializeSnapshotEnvelope(registry);
    const parsed = JSON.parse(raw) as ReturnType<typeof createSnapshotEnvelope>;
    expect(parsed.format).toBe("synqel.snapshot.v1");
    expect(parsed.snapshot.actions).toHaveLength(1);
  });

  it("synqelSnapshotJsonResponse sets JSON content-type", async () => {
    const res = synqelSnapshotJsonResponse(registry);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(body.format).toBe("synqel.snapshot.v1");
  });
});

describe("getSnapshot stability", () => {
  it("returns the same object until the registry changes", () => {
    const registry = new SemanticRegistry();
    registry.registerEntity({ id: "e", type: "widget" });
    const first = registry.getSnapshot();
    expect(registry.getSnapshot()).toBe(first);

    registry.updateEntity({ id: "e", type: "widget", metadata: { n: 1 } });
    const second = registry.getSnapshot();
    expect(second).not.toBe(first);
    expect(second.entities[0]?.metadata).toEqual({ n: 1 });

    registry.removeEntity("e");
    expect(registry.getSnapshot()).not.toBe(second);
    expect(registry.getSnapshot().entities).toHaveLength(0);
  });

  it("does not change on reads or executions", async () => {
    const registry = new SemanticRegistry();
    registry.registerEntity({ id: "e", type: "widget" });
    registry.registerAction({ id: "q", intent: "query" });
    registry.bindAction("q", () => "ok");
    const before = registry.getSnapshot();
    registry.getEntity("e");
    await registry.executeAction("q", { actor: "agent", roles: [] });
    expect(registry.getSnapshot()).toBe(before);
  });

  it("starts fresh after reset", () => {
    const registry = new SemanticRegistry();
    registry.registerEntity({ id: "e", type: "widget" });
    const before = registry.getSnapshot();
    registry.reset();
    const after = registry.getSnapshot();
    expect(after).not.toBe(before);
    expect(after.entities).toHaveLength(0);
  });
});
