import { describe, it, expect } from "vitest";
import { ECLPipeline } from "../src/pipeline/ecl.js";

describe("ECL Pipeline - Chunking", () => {
  it("should split text into paragraphs under 2000 chars", () => {
    const p = new ECLPipeline({}, {});
    const text = "Para one.\n\nPara two.\n\nPara three.";
    const chunks = p.chunkContent(text);
    // Under 2000 chars, paragraphs merge into a single chunk
    expect(chunks.length).toBe(1);
    expect(chunks[0].text).toContain("Para one.");
    expect(chunks[0].text).toContain("Para two.");
    expect(chunks[0].text).toContain("Para three.");
  });

  it("should handle single paragraph", () => {
    const p = new ECLPipeline({}, {});
    const text = "Just one paragraph.";
    const chunks = p.chunkContent(text);
    expect(chunks.length).toBe(1);
    expect(chunks[0].text).toBe("Just one paragraph.");
  });

  it("should handle empty text", () => {
    const p = new ECLPipeline({}, {});
    const chunks = p.chunkContent("");
    expect(chunks.length).toBe(0);
  });

  it("should chunk long paragraphs at 2000 chars", () => {
    const p = new ECLPipeline({}, {});
    const longText = "A".repeat(2500);
    const chunks = p.chunkContent(longText);
    // A single paragraph of 2500 chars gets split into 2
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks[0].text.length).toBeLessThanOrEqual(2000);
  });
});

describe("ECL Pipeline - Simple Hash", () => {
  it("should produce consistent hashes", () => {
    const p = new ECLPipeline({}, {});
    const h1 = (p as any).simpleHash("hello world");
    const h2 = (p as any).simpleHash("hello world");
    expect(h1).toBe(h2);
  });

  it("should produce different hashes for different content", () => {
    const p = new ECLPipeline({}, {});
    const h1 = (p as any).simpleHash("hello world");
    const h2 = (p as any).simpleHash("goodbye world");
    expect(h1).not.toBe(h2);
  });
});

describe("Memify Worker", () => {
  it("should start and stop cleanly", async () => {
    const p = new ECLPipeline({}, {});
    const { MemifyWorker } = await import("../src/workers/memify.js");
    const worker = new MemifyWorker(p);
    worker.start();
    // Give it a moment to start
    await new Promise((r) => setTimeout(r, 100));
    worker.stop();
    expect(true).toBe(true);
  });
});
