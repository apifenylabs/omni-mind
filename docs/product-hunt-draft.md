# Product Hunt Launch Draft

## Title
**OmniMind — Sovereign Memory Control Plane for OpenClaw Agents** 🧠⚓

## Tagline
The memory layer that finally makes AI agents remember forever — 100% local, free, and self-evolving.

## Short Description
OmniMind gives OpenClaw agents persistent, multi-episodic memory with temporal recall, semantic/procedural knowledge graphs, and nightly self-evolution. No cloud, no API keys, no monthly bills — just local-first memory that actually works.

## Body
Every OpenClaw user knows the pain: agents with 20-minute amnesia, context limits, and lost conversations. OmniMind is the memory layer that fixes this — permanently.

**What it does:**
- **ECL Pipeline** (Extract → Cognify → Load): watches MEMORY.md + daily notes, chunks content, extracts entities/relationships via LLM, embeds vectors, and loads into a 3-store architecture
- **Multi-episodic + temporal recall**: filter memory by session, conversation ID, or timestamp range via LanceDB `.where()` pre-filtering
- **Semantic/procedural knowledge graph**: Kuzu graph database stores entity relationships, preferences, and procedural patterns
- **xMemory-style compression**: nightly Memify worker compresses episodic memories into higher-level semantic summaries (automatic memory hierarchy)
- **100% local-first**: LanceDB (vector) + Kuzu (graph) + SQLite (provenance) — zero cloud dependencies, zero cost

**Why OmniMind is different:**
- Not a hosted API (no Mem0 bills, no Pinecone credits)
- Not a generic vector store — purpose-built for OpenClaw's Markdown-first paradigm
- Self-evolving — memory gets smarter over time as the Memify worker compresses and strengthens connections
- Full ownership — MIT license, run it on a Raspberry Pi

**Tech stack:**
- Vector: LanceDB (embedded, zero-deps)
- Graph: Kuzu (embedded, columnar)
- Provenance: SQLite (embedded)
- Embeddings: Ollama (bge-m3 default)
- LLM: DeepSeek / any OpenClaw-compatible model

**Perfect for:**
- OpenClaw power users tired of context window limits
- Multi-agent systems that need shared persistent memory
- Anyone building agents that learn from conversations over days/weeks

**Stack:**
LanceDB + Kuzu + SQLite + Ollama

**Hunter:** Apifeny Labs

## Links
- GitHub: https://github.com/apifenylabs/omni-mind
- Install: `openclaw plugins install @openclaw/omni-mind`
- Docs: https://github.com/apifenylabs/omni-mind#readme

## Call to Action
Give your OpenClaw agents memory that lasts. Install in 30 seconds, zero configuration, forever free.
