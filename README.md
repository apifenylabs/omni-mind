# OmniMind — Sovereign Memory Control Plane for OpenClaw

**MVP Complete (v0.3.0)** — Full ECL pipeline + Kuzu knowledge graph + xMemory-style compression. 100% local, zero-cost, Markdown-first.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

---

## What It Solves

OpenClaw agents have a ~20-minute context window. Every new session, your agent forgets everything. `MEMORY.md` helps, but it's static — no vector search, no temporal recall, no relationship tracking.

**OmniMind gives OpenClaw agents persistent, self-evolving memory** — across sessions, conversations, and days. All local, all free, all yours.

## Features

| Feature | Status |
|---------|--------|
| **ECL Pipeline** — Markdown → chunk → embed → load to 3 stores | ✅ v0.3.0 |
| **Multi-episodic + temporal recall** — filter by session, conv ID, timestamp range | ✅ v0.3.0 |
| **Semantic/procedural knowledge graph** — Kuzu nodes + weighted relations | ✅ v0.3.0 |
| **xMemory-style compression** — nightly Memify worker compresses episodic → semantic | ✅ v0.3.0 |
| **Self-evolution** — prune, strengthen edges, derive preferences | ✅ v0.3.0 |
| **100% local-first** — LanceDB + Kuzu + SQLite, zero cloud | ✅ v0.3.0 |
| **OpenClaw native** — registers as memory slot, auto-indexes MEMORY.md | ✅ v0.3.0 |
| Multi-agent shared memory | 🚧 v0.4 |
| Cloud tier ($29-49/mo) | 🚧 v0.4 |
| Memory-as-Asset marketplace | 🚧 v1.0 |

## Quick Install

```bash
openclaw plugins install @openclaw/omni-mind
```

Or from source:

```bash
git clone https://github.com/apifenylabs/omni-mind.git
cd omni-mind
npm install && npm run build
openclaw plugins install ./
```

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    OmniMind Plugin                       │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  MEMORY.md ──▶  ECL Pipeline  ──▶  LanceDB (vectors)    │
│  daily/*.md  │  (Extract →     │──▶  Kuzu (graph)       │
│               │   Cognify →     │──▶  SQLite (provenance)│
│               │   Load)         │                        │
│               └────────┬────────┘                        │
│                        │                                 │
│                  ┌─────▼──────┐                          │
│                  │  Memify    │ (nightly compression)    │
│                  │  Worker    │ (prune + strengthen)     │
│                  └─────┬──────┘                          │
│                        │                                 │
│  API ──▶  memory_add() │ memory_recall() │ search()      │
│                                                          │
│  OpenClaw hook: beforeAgentRun → inject recall           │
└─────────────────────────────────────────────────────────┘
```

### Storage Layers

| Store | Purpose | Type |
|-------|---------|------|
| **LanceDB** | Vector embeddings for semantic search | Columnar, embedded |
| **Kuzu** | Knowledge graph (entities, relationships, preferences) | Columnar, embedded |
| **SQLite** | Metadata, provenance, pipeline tracking | Relational, embedded |

### Pipeline Steps

1. **Extract** — Watch MEMORY.md + daily notes; chunk by paragraphs (max 2000 chars)
2. **Cognify** — Embed via Ollama bge-m3; extract entities/relations via LLM; summarize
3. **Load** — Write vector to LanceDB, graph nodes/edges to Kuzu, provenance to SQLite

## API

### `memory_add(payload)`

```js
await api.memory_add({
  text: "User prefers dark mode",
  sessionId: "sess-123",
  convId: "conv-456",
  metadata: { source: "telegram" }
});
```

### `memory_recall(query)`

```js
// Multi-episodic recall with temporal filtering
const results = await api.memory_recall({
  sessionId: "sess-123",
  timestampRange: { start: "2026-05-01", end: "2026-05-15" },
  limit: 20,
  includeGraph: true  // include Kuzu graph neighbors
});
```

### `memory_search(query)`

```js
// Text-based fallback search
const results = await api.memory_search({ text: "dark mode preferences" });
```

## Configuration

Via `openclaw.plugin.json` configSchema:

```js
{
  "embeddingModel": "bge-m3",      // Embedding model for vector search
  "llmProvider": "deepseek",       // LLM for graph extraction + summarization
  "enableMemifyWorker": true,      // Enable nightly compression + evolution
  "autoIndexMarkdown": true        // Auto-index MEMORY.md + daily notes
}
```

## Stack

- **Runtime**: OpenClaw Plugin SDK
- **Vector DB**: [LanceDB](https://lancedb.github.io/lancedb/) (embedded, columnar)
- **Graph DB**: [Kuzu](https://kuzudb.com/) (embedded, columnar)
- **Relational**: SQLite (via better-sqlite3)
- **Embeddings**: Ollama (bge-m3) or any compatible provider
- **LLM**: DeepSeek / any OpenClaw-compatible model
- **Language**: TypeScript (ESM)

## Roadmap

| Version | What |
|---------|------|
| **v0.3.0** ✅ | Full Kuzu graph + compression + launch prep |
| **v0.4.0** 🚧 | Multi-agent shared memory + Cloud tier ($29-49/mo) |
| **v1.0.0** | Memory-as-Asset export + marketplace hooks |

## Development

```bash
# Install
npm install

# Build
npm run build

# Test
npm test

# Watch mode
npm run dev
```

## Launch Assets

- [Product Hunt Draft](docs/product-hunt-draft.md)
- [r/openclaw Launch Post](docs/launch-post-reddit.md)

## Community

- [GitHub Issues](https://github.com/apifenylabs/omni-mind/issues)
- [OpenClaw Discord](https://discord.com/invite/clawd) — #omni-mind channel

## License

MIT — see [LICENSE](LICENSE).
