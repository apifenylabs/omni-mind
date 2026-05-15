import { describe, it, expect } from "vitest";

// Unit tests for ECL pipeline components
// Full integration tests require an OpenClaw runtime

describe("ECL Pipeline - Chunking", () => {
  it("should split text into paragraphs", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});
    const text = "Para one.\n\nPara two.\n\nPara three.";
    const chunks = p.chunkContent(text);
    expect(chunks.length).toBe(3);
    expect(chunks[0].text).toBe("Para one.");
  });

  it("should handle single paragraph", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});
    const text = "Just one paragraph.";
    const chunks = p.chunkContent(text);
    expect(chunks.length).toBe(1);
  });

  it("should handle empty text", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});
    const chunks = p.chunkContent("");
    expect(chunks.length).toBe(0);
  });

  it("should chunk long paragraphs at 2000 chars", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});
    const longText = "A".repeat(2500);
    const chunks = p.chunkContent(longText);
    expect(chunks.length).toBe(2);
  });
});

describe("ECL Pipeline - Simple Hash", () => {
  it("should produce consistent hashes", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});

    // Access the private method via prototype
    const hash1 = (p as any).simpleHash("hello world");
    const hash2 = (p as any).simpleHash("hello world");
    expect(hash1).toBe(hash2);
  });

  it("should produce different hashes for different content", () => {
    const { ECLPipeline } = require("../src/pipeline/ecl");
    const p = new ECLPipeline({}, {});

    const hash1 = (p as any).simpleHash("hello world");
    const hash2 = (p as any).simpleHash("goodbye world");
    expect(hash1).not.toBe(hash2);
  });
});

describe("Memify Worker", () => {
  it("should start and stop cleanly", () => {
    const { MemifyWorker } = require("../src/workers/memify");
    const worker = new MemifyWorker({} as any);
    worker.start();
    worker.stop();
    // No errors = pass
  });
});
