# Launch Post — r/openclaw

## Title
**OmniMind: The missing memory layer for OpenClaw is here** 🧠⚓

## Body

After weeks of building, I'm releasing **OmniMind** — an open-source, local-first memory control plane for OpenClaw agents.

### The problem
OpenClaw agents have a ~20-minute context window. Every new session, your agent forgets everything. MEMORY.md helps, but it's static — no vector search, no temporal recall, no relationship tracking.

### The solution
OmniMind is a native OpenClaw plugin that gives agents persistent, self-evolving memory:

- **ECL Pipeline**: watches MEMORY.md + daily notes, chunks, embeds, and loads into a 3-store architecture
- **Multi-episodic recall**: filter by session, conversation, or time range
- **Knowledge graph**: entities + relationships stored in Kuzu graph DB
- **Self-evolution**: nightly Memify worker compresses episodic → semantic memory
- **100% local**: LanceDB + Kuzu + SQLite, zero cloud, zero cost

### Install
```bash
openclaw plugins install @openclaw/omni-mind
```

### Quick start
1. Install the plugin
2. Enable as memory slot in config
3. Your agent now remembers across sessions

### GitHub
https://github.com/apifenylabs/omni-mind

### Roadmap
- v0.3: MIT license, MVP complete
- v0.4: Multi-agent shared memory + cloud tier
- v1.0: Memory-as-Asset marketplace (TBD)

Built with @lancedb, Kuzu, and all the AI magic we love. Feedback welcome!

---

*P.S. Product Hunt launch coming this week — if OmniMind saves you from re-pasting context every 20 minutes, a star on GitHub helps the algorithm gods 🙏*
