# OmniMind — OpenClaw Native Sovereign Memory

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Markdown-first ECL (Extract → Cognify → Load) memory layer for OpenClaw agents. Multi-episodic, semantic/procedural, temporal recall. 100% local-first (LanceDB + SQLite).

## Status

✅ **v0.2.0** — Full ECL pipeline + Memify worker + storage schemas. Multi-episodic temporal recall working.

## Install

```bash
openclaw plugins install @openclaw/omni-mind
```

Or from local:

```bash
git clone https://github.com/apifenylabs/omni-mind.git
cd omni-mind
npm install
npm run build
openclaw plugins install ./
```

## Features (MVP)

- **Full ECL pipeline** — Markdown → chunk → cognify (graph extract + LLM summarize) → load to all stores
- **Multi-episodic + temporal recall** — filter by session, conversation ID, timestamp range via LanceDB `.where()`
- **Semantic/procedural extraction** — chunk + embed + LLM graph extraction
- **Three storage layers** — LanceDB (vector), Kuzu (graph), SQLite (provenance)
- **Functional Memify worker** — nightly self-evolution cycle (prune/strengthen/derive)
- **Local-first** — no cloud, no cost

## Configuration

Via `openclaw.plugin.json` configSchema:

| Option | Default | Description |
|--------|---------|-------------|
| `embeddingModel` | `bge-m3` | Embedding model for vector search |
| `llmProvider` | `deepseek` | LLM provider for graph extraction |
| `enableMemifyWorker` | `true` | Enable periodic self-evolution |
| `autoIndexMarkdown` | `true` | Auto-index Markdown workspace files |

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│  Extract     │ ──▶ │  Cognify     │ ──▶ │  Load       │
│  (chunk +    │     │  (embed +    │     │  (LanceDB   │
│   metadata)  │     │   graph)     │     │   + SQLite) │
└─────────────┘     └──────────────┘     └─────────────┘
```

See [knowledge/strategic/omnimind-greenlight-manifesto-2026-05-15.md](https://github.com/apifenylabs/omni-mind) for full vision and PRD.

## Roadmap

| PR | What |
|----|------|
| #1 ✅ | ECL skeleton + multi-episodic recall + Memify stub |
| #2 ✅ | Full ECL pipeline + Memify worker + Kuzu graph schema + tests |
| #3 | Full Kuzu graph operations + compression + Product Hunt launch |
| #4 | Cloud tier ($29-49/mo) + multi-agent shared memory |

## License

MIT — see [LICENSE](LICENSE).
