import { describe, it, expect, beforeAll, afterAll } from "vitest";

// Mock API for unit testing
const mockApi = {
  embeddings: {
    embed: async (text: string) => new Array(768).fill(0.01),
  },
  llm: {
    generate: async (opts: { prompt: string }) => `Summary: ${opts.prompt.slice(0, 50)}...`,
    generateStructured: async (opts: { prompt: string; schema: any }) => ({
      entities: [{ name: "Test Entity", type: "concept" }],
      relations: [{ source: "chunk-1", target: "chunk-2", type: "related", weight: 1.0 }],
    }),
  },
  readFile: async (path: string) => `# Test Memory\n\nThis is a test paragraph.\n\nAnother paragraph for testing.`,
  watchWorkspaceFiles: (patterns: string[], cb: any) => {
    // No-op for tests
  },
};

describe("OmniMind E2E — Multi-session Recall", () => {
  let pipeline: any;

  beforeAll(async () => {
    const { ECLPipeline } = await import("../src/pipeline/ecl");
    pipeline = new ECLPipeline(
      { embeddingModel: "bge-m3", autoIndexMarkdown: false },
      mockApi,
    );
    await pipeline.initStorage();
  });

  afterAll(() => {
    // Cleanup test DBs
    try {
      const fs = require("fs");
      if (fs.existsSync("omnimind.db")) fs.unlinkSync("omnimind.db");
    } catch {}
  });

  it("stores and recalls memories for a specific session", async () => {
    // Store memories in session 1
    await pipeline.addMemory({
      text: "User prefers dark mode in session 1",
      convId: "conv1",
      sessionId: "sess1",
    });

    await pipeline.addMemory({
      text: "User set font size to large",
      convId: "conv1",
      sessionId: "sess1",
    });

    // Store different memory in session 2
    await pipeline.addMemory({
      text: "User prefers light mode in session 2",
      convId: "conv2",
      sessionId: "sess2",
    });

    // Recall session 1 only
    const recall = await pipeline.recallMultiEpisodic({ sessionId: "sess1" });
    expect(recall.length).toBeGreaterThanOrEqual(1);
    // All results should have session_id = "sess1"
    for (const r of recall) {
      expect(r.session_id).toBe("sess1");
    }
  });

  it("filters by conversation ID", async () => {
    const recall = await pipeline.recallMultiEpisodic({ convId: "conv2" });
    expect(recall.length).toBeGreaterThanOrEqual(1);
    for (const r of recall) {
      expect(r.conv_id).toBe("conv2");
    }
  });

  it("filters by timestamp range", async () => {
    const now = new Date().toISOString();
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    const tomorrow = new Date(Date.now() + 86400000).toISOString();

    const recall = await pipeline.recallMultiEpisodic({
      timestampRange: { start: yesterday, end: tomorrow },
    });

    expect(recall.length).toBeGreaterThanOrEqual(1);
  });

  it("handles text search fallback", async () => {
    const results = await pipeline.search({ text: "dark mode" });
    expect(results.length).toBeGreaterThanOrEqual(1);
  });
});

describe("OmniMind E2E — Compression", () => {
  let pipeline: any;

  beforeAll(async () => {
    const { ECLPipeline } = await import("../src/pipeline/ecl");
    pipeline = new ECLPipeline(
      { embeddingModel: "bge-m3", autoIndexMarkdown: false },
      mockApi,
    );
    await pipeline.initStorage();

    // Seed some test data
    await pipeline.addMemory({
      text: "User discussed project timeline. Deadline is Friday.",
      sessionId: "proj-sess",
      convId: "proj-conv",
    });
    await pipeline.addMemory({
      text: "User agreed to review the pull request by Thursday.",
      sessionId: "proj-sess",
      convId: "proj-conv",
    });
    await pipeline.addMemory({
      text: "User asked for code review on the authentication module.",
      sessionId: "proj-sess",
      convId: "proj-conv",
    });
  });

  it("compresses recent episodic memories into semantic summaries", async () => {
    const result = await pipeline.runCompression();
    expect(result.compressed).toBeGreaterThanOrEqual(1);
    expect(result.created).toBeGreaterThanOrEqual(1);

    // Verify compressed entries are marked
    const stmt = pipeline.sqlite.prepare("SELECT COUNT(*) as count FROM data_points WHERE status = 'compressed'");
    const compressed = stmt.get() as any;
    expect(compressed.count).toBeGreaterThanOrEqual(1);
  });
});

describe("OmniMind E2E — Graph Operations", () => {
  let pipeline: any;

  beforeAll(async () => {
    const { ECLPipeline } = await import("../src/pipeline/ecl");
    pipeline = new ECLPipeline(
      { embeddingModel: "bge-m3", autoIndexMarkdown: false },
      mockApi,
    );
    await pipeline.initStorage();

    await pipeline.addMemory({
      text: "User loves hiking in Hong Kong trails.",
      sessionId: "graph-test",
    });
  });

  it("can query graph edges from SQLite", () => {
    const edges = pipeline.sqlite
      .prepare("SELECT * FROM graph_edges LIMIT 5")
      .all() as any[];
    // Should have edges from LLM-extracted relations
    expect(edges.length).toBeGreaterThanOrEqual(1);
    expect(edges[0]).toHaveProperty("source_id");
    expect(edges[0]).toHaveProperty("target_id");
    expect(edges[0]).toHaveProperty("relation_type");
  });
});
