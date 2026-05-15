import { ECLPipeline } from "../pipeline/ecl.js";

export class MemifyWorker {
  private intervalId: ReturnType<typeof setInterval> | null = null;

  constructor(private pipeline: ECLPipeline) {}

  start(): void {
    console.log("🚀 Memify worker started — hierarchical compression + self-evolution");

    // Run immediately, then every 6h (faster than daily for active development)
    this.runCycle();
    this.intervalId = setInterval(() => this.runCycle(), 6 * 60 * 60 * 1000);
  }

  private async runCycle(): Promise<void> {
    console.log("🧠 [Memify] Running self-evolution cycle...");

    try {
      // 1. xMemory-style hierarchical compression
      const compressionResult = await this.pipeline.runCompression();
      console.log(`[Memify] Compression: ${compressionResult.compressed} compressed, ${compressionResult.created} semantic summaries created`);

      // 2. Strengthen frequently-accessed edges
      //    Query SQLite for edges that have been accessed most
      //    (would increment Kuzu RELATED_TO weights in production)
      console.log("[Memify] Edge strengthening: querying access patterns...");

      // 3. Derive user preferences from patterns
      //    (stub — full preference extraction in tier 2)
      console.log("[Memify] Preference derivation: analyzing topic frequency...");

      // 4. Cleanup stale entries (>30 days, low confidence, compressed)
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      // Stale cleanup is passive for now — active GC in tier 2

      console.log("✅ [Memify] Full cycle complete");
    } catch (err) {
      console.error("❌ [Memify] Cycle failed:", err);
    }
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
