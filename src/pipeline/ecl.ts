import * as lancedb from "@lancedb/lancedb";
import * as kuzu from "kuzu";
import Database from "better-sqlite3";

export interface Chunk {
  id: string;
  text: string;
  type?: "episodic" | "semantic" | "procedural";
  confidence?: number;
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
  includeGraph?: boolean; // include Kuzu graph results in response
}

export interface GraphRelation {
  sourceId: string;
  targetId: string;
  type: string;
  weight?: number;
}

export class ECLPipeline {
  private sqlite: any;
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
        status TEXT DEFAULT 'active',
        type TEXT DEFAULT 'episodic',
        confidence REAL DEFAULT 1.0,
        access_count INTEGER DEFAULT 0,
        last_accessed TEXT
      );

      CREATE TABLE IF NOT EXISTS pipeline_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT,
        status TEXT NOT NULL DEFAULT 'running',
        files_processed INTEGER DEFAULT 0,
        compression_count INTEGER DEFAULT 0,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS graph_edges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        relation_type TEXT NOT NULL DEFAULT 'related',
        weight REAL DEFAULT 1.0,
        timestamp TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_graph_edges_source ON graph_edges(source_id);
      CREATE INDEX IF NOT EXISTS idx_graph_edges_target ON graph_edges(target_id);
      PRAGMA foreign_keys = OFF;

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
          type: "episodic",
          confidence: 1.0,
        },
      ]);
    }

    // === Kuzu: full knowledge graph ===
    try {
      this.kuzuConn = new kuzu.Database("kuzu_data");
      const conn = new kuzu.Connection(this.kuzuConn);
      conn.querySync(`
        CREATE NODE TABLE IF NOT EXISTS MemoryNode (
          node_id STRING PRIMARY KEY,
          type STRING,
          text STRING,
          timestamp STRING,
          conv_id STRING,
          session_id STRING,
          confidence DOUBLE
        )
      `);
      conn.querySync(`
        CREATE REL TABLE IF NOT EXISTS RELATED_TO (
          FROM MemoryNode TO MemoryNode,
          relation_type STRING,
          weight DOUBLE DEFAULT 1.0,
          timestamp STRING
        )
      `);
      console.log("[OmniMind] Kuzu full graph schema initialized");
    } catch (err) {
      console.warn("[OmniMind] Kuzu init failed:", (err as Error).message);
    }

    console.log("[OmniMind] Storage initialized: SQLite + LanceDB + Kuzu (full graph)");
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

      // Hard split at 2000 chars per chunk, even within a paragraph
      if (trimmed.length > 2000) {
        // If we have accumulated content, flush it first
        if (current) {
          chunks.push({ id: `chunk-${Date.now()}-${index++}`, text: current.trim() });
          current = "";
        }
        // Break long paragraph into sub-chunks
        let remaining = trimmed;
        while (remaining.length > 0) {
          chunks.push({
            id: `chunk-${Date.now()}-${index++}`,
            text: remaining.slice(0, 2000).trim(),
          });
          remaining = remaining.slice(2000);
        }
        continue;
      }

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
        if (this.api.embeddings?.embed) {
          embedding = await this.api.embeddings.embed(
            chunk.text,
            this.config.embeddingModel || "bge-m3",
          );
        }
      } catch {
        // Graceful fallback
      }

      // Step 2-3: Graph extract + summary via LLM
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
    const chunkType = chunk.type || "episodic";
    const confidence = chunk.confidence ?? 1.0;

    // === LanceDB (vector) ===
    const table = await this.lancedbConn!.openTable("memories");
    await (table as any).add([
      {
        id: chunk.id,
        text: `${summary}\n\n${chunk.text}`,
        vector: embedding,
        timestamp,
        conv_id: convId,
        session_id: sessionId,
        type: chunkType,
        confidence,
      },
    ]);

    // === Kuzu (graph) with querySync ===
    if (this.kuzuConn) {
      try {
        const conn = new kuzu.Connection(this.kuzuConn);
        // Escape string values manually since Kuzu JS bindings vary
        const escapedText = chunk.text.slice(0, 500).replace(/'/g, "''");
        const escapedSummary = summary.replace(/'/g, "''");

        conn.querySync(
          `MERGE (n:MemoryNode {node_id: '${chunk.id}'})
           SET n.type = '${chunkType}',
               n.text = '${escapedSummary}: ${escapedText}',
               n.timestamp = '${timestamp}',
               n.conv_id = '${convId}',
               n.session_id = '${sessionId}',
               n.confidence = ${confidence}`,
        );

        // Create graph edges from LLM-extracted relations
        if (graphData?.relations && Array.isArray(graphData.relations)) {
          for (const rel of graphData.relations) {
            const targetId = rel.target || rel.targetId;
            const relType = rel.type || rel.relation_type || "related";
            const weight = rel.weight ?? 1.0;

            // Ensure target node exists (as placeholder)
            conn.querySync(
              `MERGE (t:MemoryNode {node_id: '${targetId}'})
               SET t.text = 'auto-extracted: ${targetId}'`,
            );
            conn.querySync(
              `MATCH (a:MemoryNode {node_id: '${chunk.id}'})
               MATCH (b:MemoryNode {node_id: '${targetId}'})
               CREATE (a)-[r:RELATED_TO {relation_type: '${relType}', weight: ${weight}, timestamp: '${timestamp}'}]->(b)`,
            );
          }
        }
      } catch {
        // Kuzu graph insert failed — non-critical
      }
    }

    // === SQLite (provenance) ===
    const stmt = this.sqlite.prepare(`
      INSERT OR REPLACE INTO data_points (id, text, chunk_id, timestamp, conv_id, session_id, content_hash, status, type, confidence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const hash = this.simpleHash(chunk.text);
    stmt.run(chunk.id, chunk.text.slice(0, 1000), chunk.id, timestamp, convId, sessionId, hash, "active", chunkType, confidence);

    // === SQLite graph edges (redundant with Kuzu for provenance) ===
    if (graphData?.relations && Array.isArray(graphData.relations)) {
      const edgeStmt = this.sqlite.prepare(`
        INSERT OR IGNORE INTO graph_edges (source_id, target_id, relation_type, weight, timestamp)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const rel of graphData.relations) {
        const targetId = rel.target || rel.targetId;
        const relType = rel.type || rel.relation_type || "related";
        const weight = rel.weight ?? 1.0;
        edgeStmt.run(chunk.id, targetId, relType, weight, timestamp);
      }
    }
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
        // LanceDB doesn't support BETWEEN, use AND
        predicates.push(`timestamp >= '${start}' AND timestamp <= '${end}'`);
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

    // Optionally enrich with Kuzu graph neighbors
    if (query.includeGraph && this.kuzuConn && results.length > 0) {
      try {
        const conn = new kuzu.Connection(this.kuzuConn);
        const ids = results.map((r: any) => `'${r.id}'`).join(",");
        const graphResults = conn.querySync(
          `MATCH (n:MemoryNode)-[r:RELATED_TO]->(m:MemoryNode)
           WHERE n.node_id IN [${ids}]
           RETURN n.node_id, m.node_id, r.relation_type, r.weight`,
        );
        return { vector: results, graph: graphResults } as any;
      } catch {
        // Graph enrichment failed — return vector results only
      }
    }

    return results;
  }

  async search(query: MemoryPayload & { text: string }): Promise<any[]> {
    if (query.text) {
      const stmt = this.sqlite.prepare(
        "SELECT * FROM data_points WHERE text LIKE ? LIMIT ?",
      );
      return stmt.all(`%${query.text}%`, 20);
    }
    return [];
  }

  async getGraph(query: { nodeId: string; maxHops?: number }): Promise<any[]> {
    if (!this.kuzuConn) return [];
    try {
      const conn = new kuzu.Connection(this.kuzuConn);
      const results = conn.querySync(
        `MATCH (n:MemoryNode {node_id: '${query.nodeId}'})-[r:RELATED_TO*1..${query.maxHops || 2}]-(m:MemoryNode)
         RETURN n, r, m`,
      );
      return results;
    } catch {
      return [];
    }
  }

  /**
   * xMemory-style hierarchical compression
   * Decomposes episodic memories → semantic summaries → procedural patterns
   */
  async runCompression(): Promise<{ compressed: number; created: number }> {
    console.log("[OmniMind] Running xMemory-style compression cycle...");

    // Step 1: Get recent active memories (last 24h)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = this.sqlite
      .prepare("SELECT * FROM data_points WHERE timestamp > ? AND type = 'episodic' ORDER BY timestamp DESC LIMIT 50")
      .all(oneDayAgo) as any[];

    if (recent.length === 0) {
      console.log("[OmniMind] No recent memories to compress");
      return { compressed: 0, created: 0 };
    }

    // Step 2: Group by session and generate semantic summaries
    const bySession = new Map<string, any[]>();
    for (const item of recent) {
      const key = item.session_id || "default";
      if (!bySession.has(key)) bySession.set(key, []);
      bySession.get(key)!.push(item);
    }

    let compressed = 0;
    let created = 0;

    for (const [sessionId, items] of bySession) {
      // Generate a semantic summary using LLM
      const combined = items.map((i: any) => i.text).join("\n");
      let summary = combined.slice(0, 500); // fallback if no LLM

      try {
        if (this.api.llm?.generate) {
          summary = await this.api.llm.generate({
            prompt: `Compress the following conversation into a single high-level semantic fact:\n${combined.slice(0, 3000)}`,
          });
          created++;
        }
      } catch {
        // Use fallback
      }

      // Store as semantic node
      const semanticId = `semantic-${sessionId}-${Date.now()}`;
      const semanticChunk: Chunk = {
        id: semanticId,
        text: summary,
        type: "semantic",
        confidence: 0.7,
      };

      await this.loadChunk(
        semanticChunk,
        new Date().toISOString(),
        sessionId,
        items[0]?.conv_id || "",
        new Array(768).fill(0),
        summary,
        {
          relations: items.map((i: any) => ({
            target: i.id,
            type: "summarizes",
            weight: 0.8,
          })),
        },
      );

      // Step 3: Mark originals as compressed
      const updateStmt = this.sqlite.prepare(
        "UPDATE data_points SET status = 'compressed' WHERE id = ?",
      );
      for (const item of items) {
        updateStmt.run(item.id);
        compressed++;
      }
    }

    // Track in pipeline_runs
    this.sqlite
      .prepare("INSERT INTO pipeline_runs (status, compression_count) VALUES ('completed', ?)")
      .run(created);

    console.log(`[OmniMind] Compressed ${compressed} memories → ${created} semantic summaries`);
    return { compressed, created };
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
