import * as lancedb from "@lancedb/lancedb";
import Database from "better-sqlite3";

export interface MemoryEntry {
  id: string;
  text: string;
  embedding?: number[];
  sessionId?: string;
  convId?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface RecallQuery {
  queryVector?: number[];
  sessionId?: string;
  convId?: string;
  timestampRange?: { start?: string; end?: string };
  limit?: number;
}

export class ECLPipeline {
  private lancedbConn: lancedb.Connection | null = null;
  private sqlite: Database.Database | null = null;

  constructor(
    private config: Record<string, unknown>,
    private api: any,
  ) {}

  async initStorage(): Promise<void> {
    this.sqlite = new Database("omnimind.db");
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS data_points (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        session_id TEXT,
        conv_id TEXT,
        timestamp TEXT NOT NULL,
        metadata TEXT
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
      CREATE INDEX IF NOT EXISTS idx_data_points_timestamp ON data_points(timestamp);
    `);

    this.lancedbConn = await lancedb.connect("lancedb_data");
    console.log("[OmniMind] Storage initialized: SQLite + LanceDB");
  }

  watchMarkdownSources(): void {
    if (typeof this.api.watchWorkspaceFiles === "function") {
      this.api.watchWorkspaceFiles(
        ["MEMORY.md", "memory/*.md", "**/daily/*.md"],
        async (file: string) => {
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
      await this.cognify(chunks, filePath);
    } catch (err) {
      console.error(`[OmniMind] Failed to extract from ${filePath}:`, err);
    }
  }

  private chunkContent(content: string): string[] {
    const paragraphs = content.split(/\n\n+/);
    const chunks: string[] = [];
    let current = "";

    for (const p of paragraphs) {
      if ((current + p).length > 2000) {
        if (current) chunks.push(current.trim());
        current = p;
      } else {
        current += (current ? "\n\n" : "") + p;
      }
    }
    if (current.trim()) chunks.push(current.trim());

    return chunks;
  }

  async cognify(chunks: string[], sourcePath: string): Promise<void> {
    const tableNames = await this.lancedbConn!.tableNames();
    let table: lancedb.Table;

    if (tableNames.includes("memories")) {
      table = await this.lancedbConn!.openTable("memories");
    } else {
      table = await this.lancedbConn!.createTable("memories", [
        {
          id: "0",
          text: "",
          vector: new Array(768).fill(0),
          session_id: "",
          conv_id: "",
          timestamp: new Date().toISOString(),
          source: "",
        },
      ]);
    }

    for (const chunk of chunks) {
      const entry: any = {
        id: crypto.randomUUID(),
        text: chunk,
        session_id: "",
        conv_id: "",
        timestamp: new Date().toISOString(),
        source: sourcePath,
      };

      try {
        await table.add([entry]);
      } catch (err) {
        console.error("[OmniMind] Failed to write chunk:", err);
      }
    }

    // Track in SQLite
    const stmt = this.sqlite!.prepare(
      "INSERT OR IGNORE INTO pipeline_runs (status) VALUES (?)",
    );
    stmt.run("completed");

    console.log(
      `[OmniMind] Cognified ${chunks.length} chunks from ${sourcePath}`,
    );
  }

  async recallMultiEpisodic(
    query: RecallQuery = {},
  ): Promise<MemoryEntry[]> {
    const tableNames = await this.lancedbConn!.tableNames();
    if (!tableNames.includes("memories")) return [];

    const table = await this.lancedbConn!.openTable("memories");
    const queryVector = query.queryVector || new Array(768).fill(0);

    let search = table.search(queryVector).limit(query.limit || 20);

    // Multi-episodic + temporal filtering (pre-filter by default)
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
    return results as MemoryEntry[];
  }

  async addMemory(payload: Record<string, unknown>): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    const entry: any = {
      id,
      text: payload.text || "",
      session_id: payload.sessionId || "",
      conv_id: payload.convId || "",
      timestamp: new Date().toISOString(),
      source: payload.source || "api",
    };

    const tableNames = await this.lancedbConn!.tableNames();
    if (tableNames.includes("memories")) {
      const table = await this.lancedbConn!.openTable("memories");
      await table.add([entry]);
    }

    const stmt = this.sqlite!.prepare(
      "INSERT INTO data_points (id, text, session_id, conv_id, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)",
    );
    stmt.run(
      id,
      entry.text,
      entry.session_id,
      entry.conv_id,
      entry.timestamp,
      JSON.stringify(payload.metadata || {}),
    );

    return { id };
  }

  async search(query: {
    text?: string;
    limit?: number;
  }): Promise<MemoryEntry[]> {
    if (query.text) {
      const stmt = this.sqlite!.prepare(
        "SELECT * FROM data_points WHERE text LIKE ? LIMIT ?",
      );
      const rows = stmt.all(`%${query.text}%`, query.limit || 20);
      return rows as MemoryEntry[];
    }
    return [];
  }
}
