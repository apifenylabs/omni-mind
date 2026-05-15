import * as lancedb from "@lancedb/lancedb";
import * as kuzu from "kuzu";
import Database from "better-sqlite3";

export interface Chunk {
  id: string;
  text: string;
}

export interface MemoryPayload {
  text: string;
  sessionId?: string;
  convId?: string;
  timestamp?: string;
  metadata?: Record<string, unknown>;
}

export interface RecallQuery {
  text?: string;
  queryVector?: number[];
  sessionId?: string;
  convId?: string;
  timestampRange?: { start?: string; end?: string };
  limit?: number;
}

export class ECLPipeline {
  private sqlite: Database.Database;
  private lancedbConn: lancedb.Connection | null = null;
  private kuzuConn: any = null;
  private lancetables: string[] = [];

  constructor(
    private config: Record<string, unknown>,
    private api: any,
  ) {}

  async initStorage(): Promise<void> {
    // === SQLite: provenance + pipeline status ===
    this.sqlite = new Database("omnimind.db");
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS data_points (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        dataset TEXT DEFAULT 'default',
        chunk_id TEXT,
        timestamp TEXT NOT NULL DEFAULT (datetime('now')),
        conv_id TEXT,
        session_id TEXT,
        content_hash TEXT,
        status TEXT DEFAULT 'active'
      );

      CREATE TABLE IF NOT EXISTS pipeline_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT,
        status TEXT NOT NULL DEFAULT 'running',
        files_processed INTEGER DEFAULT 0,
        error TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_data_points_session ON data_points(session_id);
      CREATE INDEX IF NOT EXISTS idx_data_points_conv ON data_points(conv_id);
      CREATE INDEX IF NOT EXISTS idx_data_points_timestamp ON data_points(timestamp);
    `);

    // === LanceDB: vector store ===
    this.lancedbConn = await lancedb.connect("lancedb_data");
    const tables = await this.lancedbConn.tableNames();
    this.lancetables = tables;

    if (!tables.includes("memories")) {
      await this.lancedbConn.createTable("memories", [
        {
          id: "0",
          text: "",
          vector: new Array(768).fill(0),
          timestamp: "",
          conv_id: "",
          session_id: "",
        },
      ]);
    }

    // === Kuzu: graph database (schema stub) ===
    try {
      this.kuzuConn = new kuzu.Database("kuzu_data");
      const conn = new kuzu.Connection(this.kuzuConn);
      conn.execute(`
        CREATE NODE TABLE IF NOT EXISTS MemoryNode (
          id STRING PRIMARY KEY,
          text STRING,
          timestamp STRING,
          session_id STRING,
          conv_id STRING
        )
      `);
      conn.execute(`
        CREATE REL TABLE IF NOT EXISTS RELATED_TO (
          FROM MemoryNode TO MemoryNode,
          relationship_type STRING,
          weight DOUBLE DEFAULT 1.0
        )
      `);
      console.log("[OmniMind] Kuzu graph schema initialized");
    } catch (err) {
      console.warn("[OmniMind] Kuzu init skipped (will work fully in PR #3):", (err as Error).message);
    }

    console.log("[OmniMind] Storage initialized: SQLite + LanceDB + Kuzu");
  }

  watchMarkdownSources(): void {
    if (typeof this.api.watchWorkspaceFiles === "function") {
      this.api.watchWorkspaceFiles(
        ["MEMORY.md", "memory/*.md", "**/daily/*.md"],
        async (file: string) => {
          console.log(`[OmniMind] Watching: ${file}`);
          await this.extractFromMarkdown(file);
        },
      );
      console.log("[OmniMind] Watching Markdown sources: MEMORY.md, memory/*.md");
    } else {
      console.warn("[OmniMind] watchWorkspaceFiles not available — skipping auto-index");
    }
  }

  async extractFromMarkdown(filePath: string): Promise<void> {
    try {
      const content: string = await this.api.readFile(filePath);
      const chunks = this.chunkContent(content);
      await this.cognify(chunks, { source: filePath });
      console.log(`[OmniMind] Extracted ${chunks.length} chunks from ${filePath}`);
    } catch (err) {
      console.error(`[OmniMind] Failed to extract from ${filePath}:`, err);
    }
  }

  chunkContent(text: string): Chunk[] {
    const paragraphs = text.split(/\n\n+/);
    const chunks: Chunk[] = [];
    let current = "";
    let index = 0;

    for (const p of paragraphs) {
      const trimmed = p.trim();
      if (!trimmed) continue;

      if ((current.length + trimmed.length) > 2000) {
        if (current) {
          chunks.push({ id: `chunk-${Date.now()}-${index++}`, text: current.trim() });
        }
        current = trimmed;
      } else {
        current += (current ? "\n\n" : "") + trimmed;
      }
    }
    if (current.trim()) {
      chunks.push({ id: `chunk-${Date.now()}-${index}`, text: current.trim() });
    }

    return chunks;
  }

  async addMemory(payload: MemoryPayload): Promise<{ id: string }> {
    const { text, sessionId, convId, metadata } = payload;
    const timestamp = payload.timestamp || new Date().toISOString();
    const chunks = this.chunkContent(text);
    await this.cognify(chunks, { sessionId, convId, timestamp, metadata });

    return { id: chunks[0]?.id || `mem-${Date.now()}` };
  }

  private async cognify(
    chunks: Chunk[],
    metadata: {
      source?: string;
      sessionId?: string;
      convId?: string;
      timestamp?: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    const timestamp = metadata.timestamp || new Date().toISOString();
    const sessionId = metadata.sessionId || "";
    const convId = metadata.convId || "";

    for (const chunk of chunks) {
      // Step 1: Embedding via Ollama or API
      let embedding: number[] = new Array(768).fill(0);
      try {
        // Try OpenClaw SDK embedding if available
        if (this.api.embeddings?.embed) {
          embedding = await this.api.embeddings.embed(
            chunk.text,
            this.config.embeddingModel || "bge-m3",
          );
        }
        // Otherwise use the plugin SDK memory-lancedb path
      } catch {
        // Fallback: zero vector (will be replaced in PR #3 with proper local embedding)
      }

      // Step 2-3: Graph extract + summary via LLM (if available)
      let graphData: any = null;
      let summary = chunk.text.slice(0, 200);
      try {
        if (this.api.llm?.generateStructured) {
          graphData = await this.api.llm.generateStructured({
            prompt: `Extract entities and relationships from this text:\n${chunk.text}`,
            schema: { entities: "array", relations: "array" },
          });
        }
        if (this.api.llm?.generate) {
          summary = await this.api.llm.generate({
            prompt: `Summarize in 1 sentence:\n${chunk.text}`,
          });
        }
      } catch {
        // Graceful fallback if LLM not configured
      }

      // Step 4: Load to all stores
      await this.loadChunk(chunk, timestamp, sessionId, convId, embedding, summary, graphData, metadata.metadata);
    }
  }

  private async loadChunk(
    chunk: Chunk,
    timestamp: string,
    sessionId: string,
    convId: string,
    embedding: number[],
    summary: string,
    graphData: any | null,
    extraMetadata?: Record<string, unknown>,
  ): Promise<void> {
    // === LanceDB (vector) ===
    const table = await this.lancedbConn!.openTable("memories");
    await table.add([
      {
        id: chunk.id,
        text: `${summary}\n\n${chunk.text}`,
        vector: embedding,
        timestamp,
        conv_id: convId,
        session_id: sessionId,
      },
    ]);

    // === Kuzu (graph) ===
    if (this.kuzuConn && graphData) {
      try {
        const conn = new kuzu.Connection(this.kuzuConn);
        conn.execute(
          `MERGE (m:MemoryNode {id: $id}) SET m.text = $text, m.timestamp = $ts, m.session_id = $sid, m.conv_id = $cid`,
          {
            id: chunk.id,
            text: chunk.text.slice(0, 500),
            ts: timestamp,
            sid: sessionId,
            cid: convId,
          },
        );
      } catch {
        // Kuzu operations will be fully implemented in PR #3
      }
    }

    // === SQLite (provenance) ===
    const stmt = this.sqlite.prepare(`
      INSERT OR REPLACE INTO data_points (id, text, chunk_id, timestamp, conv_id, session_id, content_hash, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const hash = this.simpleHash(chunk.text);
    stmt.run(chunk.id, chunk.text.slice(0, 1000), chunk.id, timestamp, convId, sessionId, hash, "active");
  }

  async recallMultiEpisodic(query: RecallQuery = {}): Promise<any[]> {
    if (!this.lancedbConn) return [];

    const tables = await this.lancedbConn.tableNames();
    if (!tables.includes("memories")) return [];

    const table = await this.lancedbConn.openTable("memories");

    // Build query vector
    let queryVector = query.queryVector;
    if (!queryVector && query.text) {
      try {
        if (this.api.embeddings?.embed) {
          queryVector = await this.api.embeddings.embed(query.text, this.config.embeddingModel || "bge-m3");
        }
      } catch {
        queryVector = new Array(768).fill(0);
      }
    }
    queryVector = queryVector || new Array(768).fill(0);

    let search = table.search(queryVector).limit(query.limit || 20);

    // Multi-episodic + temporal pre-filtering
    const predicates: string[] = [];
    if (query.sessionId) {
      predicates.push(`session_id = '${query.sessionId}'`);
    }
    if (query.convId) {
      predicates.push(`conv_id = '${query.convId}'`);
    }
    if (query.timestampRange) {
      const { start, end } = query.timestampRange;
      if (start && end) {
        predicates.push(`timestamp BETWEEN '${start}' AND '${end}'`);
      } else if (start) {
        predicates.push(`timestamp >= '${start}'`);
      } else if (end) {
        predicates.push(`timestamp <= '${end}'`);
      }
    }

    if (predicates.length > 0) {
      search = search.where(predicates.join(" AND "));
    }

    const results = await search.toArray();
    return results;
  }

  async search(query: MemoryPayload & { text: string }): Promise<any[]> {
    // Text-based search (fallback when vector search unavailable)
    if (query.text) {
      const stmt = this.sqlite.prepare(
        "SELECT * FROM data_points WHERE text LIKE ? LIMIT ?",
      );
      return stmt.all(`%${query.text}%`, 20);
    }
    return [];
  }

  private simpleHash(text: string): string {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return hash.toString(16);
  }
}
