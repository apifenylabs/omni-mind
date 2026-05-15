import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { ECLPipeline } from "./pipeline/ecl.js";
import { MemifyWorker } from "./workers/memify.js";

export default definePluginEntry({
  async init(config: any, api: any) {
    console.log("[OmniMind] Initializing ECL pipeline...");
    const pipeline = new ECLPipeline(config, api);
    await pipeline.initStorage();

    if (config.autoIndexMarkdown !== false) {
      pipeline.watchMarkdownSources();
    }

    // Register capability handlers on the api
    api.registerTool?.("memory_add", async (payload: any) => {
      return pipeline.addMemory(payload);
    });

    api.registerTool?.("memory_recall", async (query: any) => {
      return pipeline.recallMultiEpisodic(query);
    });

    api.registerTool?.("memory_search", async (query: any) => {
      return pipeline.search(query);
    });

    if (config.enableMemifyWorker !== false) {
      const worker = new MemifyWorker(pipeline);
      worker.start();
    }

    console.log("🚀 OmniMind v0.1.0 initialized — OpenClaw agents now have sovereign persistent memory");
  },
});
