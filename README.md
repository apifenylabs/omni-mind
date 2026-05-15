# OmniMind — OpenClaw Native Sovereign Memory

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Markdown-first ECL (Extract → Cognify → Load) memory layer for OpenClaw agents. Multi-episodic, semantic/procedural, temporal recall. 100% local-first (LanceDB + SQLite).

## Status

🚧 **MVP (v0.1.0)** — First commit. Core pipeline stubs + storage initialization. Full Memify + graph (Kuzu) coming in PR #2.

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

- **Markdown-first ECL pipeline** — auto-indexes MEMORY.md + daily notes
- **Multi-episodic + temporal recall** — filter by session, conversation ID, timestamp range
- **Semantic/procedural extraction** — chunk + embed Markdown sources
- **Local-first** — no cloud, no cost, runs entirely on LanceDB + SQLite
- **Memify worker** — periodic self-evolution (stub, full in PR #2)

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
| #1 | ECL pipeline + multi-episodic recall + Memify stub |
| #2 | Full Memify worker + Kuzu graph + compression + tests |
| #3 | Cloud tier ($29-49/mo) + multi-agent shared memory |
| #4 | Memory-as-Asset export + marketplace hooks |

## License

MIT — see [LICENSE](LICENSE).
