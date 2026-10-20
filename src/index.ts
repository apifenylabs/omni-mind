import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { ECLPipeline } from "./pipeline/ecl.js";
import { MemifyWorker } from "./workers/memify.js";

export default definePluginEntry({
  id: "omni-mind",
  name: "OmniMind",
  description: "Sovereign memory control plane — ECL pipeline, Kuzu graph, xMemory compression, self-evolving. 100% local-first.",
  kind: "memory",
  register: (api) => {
    const config = (api.pluginConfig || {}) as Record<string, unknown>;
    const pipeline = new ECLPipeline(config, api);

    let initialized = false;
    async function ensureInit() {
      if (!initialized) {
        await pipeline.initStorage();
        if (config.autoIndexMarkdown !== false) {
          pipeline.watchMarkdownSources();
        }
        if (config.enableMemifyWorker !== false) {
          const worker = new MemifyWorker(pipeline);
          worker.start();
        }
        initialized = true;
      }
    }

    // Wrapper that produces AgentToolResult-compatible output
    function wrap(fn: (args: any) => Promise<any>) {
      return (toolCallId: string, params: any, signal?: any, onUpdate?: any): any => {
        return fn(params).then((result: any) => ({
          content: [{
            type: "text" as const,
            text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
          }],
          details: result,
        }));
      };
    }

    // Register tools
    api.registerTool({
      label: "memory_add",
      name: "Memory Add",
      description: "Store a memory in the ECL pipeline (LanceDB + Kuzu + SQLite)",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "Memory content to store" },
          sessionId: { type: "string", description: "Optional session identifier" },
          convId: { type: "string", description: "Optional conversation identifier" },
          timestamp: { type: "string", description: "ISO timestamp (defaults to now)" },
        },
        required: ["text"],
      },
      execute: wrap(async (args: any) => {
        await ensureInit();
        return pipeline.addMemory(args);
      }),
    });

    api.registerTool({
      label: "memory_recall",
      name: "Memory Recall",
      description: "Recall memories with multi-episodic + temporal filtering",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "Search query text" },
          sessionId: { type: "string", description: "Filter by session" },
          convId: { type: "string", description: "Filter by conversation" },
          limit: { type: "number", description: "Max results (default 20)" },
          includeGraph: { type: "boolean", description: "Include Kuzu graph neighbors" },
        },
      },
      execute: wrap(async (args: any) => {
        await ensureInit();
        return pipeline.recallMultiEpisodic(args);
      }),
    });

    api.registerTool({
      label: "memory_search",
      name: "Memory Search",
      description: "Text-based fallback search across stored memories",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "Search text" },
        },
        required: ["text"],
      },
      execute: wrap(async (args: any) => {
        await ensureInit();
        return pipeline.search(args);
      }),
    });
  },
});
