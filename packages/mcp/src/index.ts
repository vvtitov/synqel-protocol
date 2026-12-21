import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { SemanticRegistry, PolicyContext } from "@synqel/sdk";
import { serializeSnapshotEnvelope } from "@synqel/sdk";

/** Package version reported as the MCP server version; read from the shipped manifest. */
export const SYNQEL_MCP_VERSION: string = (
  createRequire(import.meta.url)("../package.json") as { version: string }
).version;

export type SynqelMcpServerOptions = {
  /**
   * The identity every `synqel_execute_action` call runs with. Defaults to
   * `{ actor: "agent", roles: [] }`. Set by the host that starts the server,
   * never by the agent.
   */
  defaultPolicyContext?: PolicyContext;
  /**
   * When `true`, `synqel_execute_action` accepts a `policyContext` argument that
   * replaces {@link defaultPolicyContext} for that call. Defaults to `false`.
   *
   * The caller chooses that identity, so an agent could claim
   * `{ actor: "human", roles: ["admin"] }` and pass every policy rule. Enable
   * this only when the MCP client is a trusted host that sets `policyContext`
   * from its own authentication, and the model cannot write tool arguments
   * directly.
   */
  allowCallerPolicyContext?: boolean;
  /**
   * When `true`, a handler that throws returns its own error message to the agent.
   * Defaults to `false`: agents receive a generic message, and the original one is
   * still emitted on the registry event bus (`action:result`) for logging.
   */
  exposeHandlerErrors?: boolean;
};

const HANDLER_ERROR_MESSAGE = "Action handler failed.";

/**
 * Registers MCP tools on an existing {@link McpServer}:
 * - `synqel_get_snapshot` — JSON envelope (`synqel.snapshot.v1`)
 * - `synqel_execute_action` — policy → validate optional Zod input → bound handler;
 *   failures set MCP `isError` and carry a Synqel error `code`
 */
export function attachSynqelRegistryToMcpServer(
  server: McpServer,
  registry: SemanticRegistry,
  options?: SynqelMcpServerOptions,
): void {
  const defaultCtx: PolicyContext = options?.defaultPolicyContext ?? {
    actor: "agent",
    roles: [],
  };
  const allowCallerCtx = options?.allowCallerPolicyContext === true;

  server.registerTool(
    "synqel_get_snapshot",
    {
      description:
        "Returns the Synqel semantic registry snapshot (entities, actions including input JSON Schema when present, workflows, capabilities).",
    },
    async () => ({
      content: [{ type: "text", text: serializeSnapshotEnvelope(registry) }],
    }),
  );

  async function execute(args: {
    actionId: string;
    input?: Record<string, unknown>;
    sessionId?: string;
    policyContext?: PolicyContext;
  }) {
    const ctx = (allowCallerCtx ? args.policyContext : undefined) ?? defaultCtx;
    const result = await registry.executeAction(args.actionId, ctx, args.input, {
      sessionId: args.sessionId,
    });
    const payload =
      !result.ok && result.code === "handler_error" && !options?.exposeHandlerErrors
        ? { ...result, message: HANDLER_ERROR_MESSAGE }
        : result;
    return {
      ...(result.ok ? {} : { isError: true }),
      content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    };
  }

  const description =
    "Execute a registered Synqel action: evaluate policy, validate inputs against the action schema when defined, then invoke the bound handler.";
  const baseInputSchema = {
    actionId: z.string(),
    input: z.record(z.string(), z.unknown()).optional(),
    sessionId: z.string().optional(),
  };

  if (allowCallerCtx) {
    server.registerTool(
      "synqel_execute_action",
      {
        description,
        inputSchema: {
          ...baseInputSchema,
          policyContext: z
            .object({
              actor: z.enum(["human", "agent", "voice"]),
              roles: z.array(z.string()),
            })
            .optional(),
        },
      },
      execute,
    );
  } else {
    // policyContext is not advertised, and the MCP SDK strips it from calls
    // that send it anyway: the identity always comes from defaultPolicyContext.
    server.registerTool(
      "synqel_execute_action",
      { description, inputSchema: baseInputSchema },
      execute,
    );
  }
}

/**
 * Stdio MCP server wired to the given registry. Host apps typically register entities/actions/handlers first, then start this process.
 */
export async function connectSynqelMcpStdio(
  registry: SemanticRegistry,
  options?: SynqelMcpServerOptions,
): Promise<McpServer> {
  const server = new McpServer(
    { name: "synqel", version: SYNQEL_MCP_VERSION },
    {
      instructions:
        "Synqel exposes your app's semantic registry over MCP: fetch the snapshot, then execute actions subject to policy and bindings.",
    },
  );
  attachSynqelRegistryToMcpServer(server, registry, options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}
