# Evaluations

`wanderlog.xml` holds 10 questions for checking how well an AI assistant can
use this server. Each one means finding the right public Wanderlog guide,
reading it and working through its lists, and has a single answer checked by
exact string match.

The questions only need the read-only guide tools (`wanderlog_search_guides`,
`wanderlog_get_guide`), and the answers come from two public guides that hadn't
been edited since 2023 when the answers were checked on 2026-12-31:

- "Lisbon Guide with Sintra and Cascais Day Trips" (`iofyeggosc`)
- "Kyoto and Osaka Guide" (`kannquhavc`)

If either guide's author edits it, an answer may go stale.

## Running them

The harness is `scripts/evaluation.py` from the
[mcp-builder skill](https://github.com/anthropics/skills/tree/main/skills/mcp-builder).
It starts this server over stdio, asks Claude each question and reports
accuracy. You need Python, an Anthropic API key and a Wanderlog cookie.

```bash
npm run build
pip install -r path/to/mcp-builder/scripts/requirements.txt
export ANTHROPIC_API_KEY=...
export WANDERLOG_COOKIE='s%3A...'

python path/to/mcp-builder/scripts/evaluation.py \
  -t stdio -c node -a dist/index.js \
  -e WANDERLOG_COOKIE="$WANDERLOG_COOKIE" \
  -o evals/report.md \
  evals/wanderlog.xml
```

The model can see every tool, including the write tools, even though no
question needs them. Run the evaluation with an account whose trips you don't
mind being touched.
