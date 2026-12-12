# Helper agent: model research (tool calling)

Legend: [V] official doc, [3P] third party, [U] unverified, [E] my estimate. Reuses docs/research/azure-foundry-proof-review-models.md (not redone).

## Comparison table

| Model | Tier needed (Global Std) | Price in / cached / out per 1M | Chat Completions + tools on Azure | Parallel tools (Azure table) | Tool benchmarks | Latency (Artificial Analysis, non-reasoning) |
|---|---|---|---|---|---|---|
| gpt-4.1-mini | Tier 0: 200 RPM / 200K TPM [V] | $0.40 / $0.10 / $1.60 [V OpenAI]. Page says "deprecated, use GPT-5 mini" [V] | Yes, strict structured outputs listed [V]. Not a reasoning model, no reasoning_effort | not read for 4.1 tab [U] (GPT-4.1 supports it, E) | tau2-bench Telecom 52.9%, tau3-Banking 5.4% [3P AA]. No BFCL found | TTFT 1.79 s, 59 tok/s [3P AA, may be an old snapshot] |
| gpt-4.1-nano | Not in Tier 0 table; Tier 1: 5,000 / 5M [V] | $0.10 / ? / $0.40 [3P nexos]; absent from OpenAI pricing page | structured outputs listed [V] | [U] | none found | none found |
| gpt-5.4-mini | Tier 1: 1,000 RPM / 1M TPM; T2 2,000/2M [V] | $0.75 / $0.075 / $4.50 [V] | Yes, no restriction (restriction is only 5.6/6.x) [V]. reasoning_effort none (OpenAI default) / low / medium / high / xhigh [V OpenAI]. `minimal` NOT supported on 5.1+ [V] | **Azure table shows "-" (not supported) for gpt-5.4-mini**, checkmark for 5.4-nano and 5.4 [V] | MCP Atlas 57.7%, Toolathlon 42.9%, tau2-bench Telecom 93.4% (all at xhigh; GPT-5 mini 74.1%) [V OpenAI blog]. BFCL not reported | Azure: TTFT 0.78-1.02 s, 155-177 tok/s [3P AA, non-reasoning] |
| gpt-5.4-nano | Tier 1: 5,000 / 5M [V] | $0.20 / $0.02 / $1.25 [V] | Yes [V] | Yes [V] | MCP Atlas 56.1%, Toolathlon 35.5%, tau2 Telecom 92.5% (xhigh) [V] | not fetched [U] |
| gpt-6-luna | Tier 1: 250 RPM / 250K TPM; T2 1,000/1M [V]; may need quota request [V prior doc] | $0.10 / $0.01 / $0.50 [V] | **Chat Completions with tools FAILS unless `reasoning_effort: "none"`** [V]; Responses API has no restriction. default effort medium [V] | Not in GPT-6 table [U] | none published by OpenAI found; AA Intelligence Index 9 non-reasoning vs 32-37 reasoning [3P] | non-reasoning TTFT 1.50 s, 119 tok/s; low 1.59 s; high 18.6 s [3P AA] |
| gpt-5.6-luna | Tier 1: 250 / 250K [V] | $0.20 / $0.02 / $1.20 [V] | Works if reasoning_effort omitted (still reasons) or `none`; fails with low/medium/high [V]. Responses API avoids it | Yes [V] | none found | high effort TTFT 25.9 s [3P] |
| o4-mini | Tier 0: 100 RPM / 100K TPM; T1 1,000/1M [V] | not listed on OpenAI page [U] (about $1.10/$4.40, E) | Yes, structured outputs [V] | [U] | none found | reasoning model, slow [E] |
| claude-haiku-5-5 | Needs pay-as-you-go, not student/trial [V prior doc] | $0.10 / ? / $0.50 under 100K [3P] | n/a here (different API) | n/a | Anthropic published no tau-bench [3P] | n/a |

## Key facts
1. GPT-5.6 / GPT-6 restriction (official, Learn "Tool calling with reasoning models", updated 2026-12-03):
   - gpt-5.6-sol/terra/luna: tools OK on Chat Completions if effort omitted or `none`; fail with low/medium/high/xhigh.
   - gpt-6-sol, gpt-6-luna, gpt-6.1-terra: fail if effort omitted; work only with `none`.
   - gpt-6-astra, gpt-6.1-sol, gpt-6.2-astra, gpt-6.2-sol: no `none`, so Chat Completions tools never work; Responses only.
   - Responses API supports every effort level with tools (recommended by Microsoft). gpt-5.4-mini/nano, gpt-4.1*, o4-mini are not affected.
2. **strict:true and parallel tool calls are mutually exclusive on Azure**: "Structured outputs are not supported with parallel function calls. When using structured outputs set parallel_tool_calls to false." [V Learn structured-outputs, updated 2026-08-24]. So pick: strict schemas (sequential calls, one extra round trip per fan-out) or non-strict + parallel. With strict, "who had TikTok at the library" style fan-out costs extra round trips.
3. Strict schema limits [V]: all fields required (emulate optional with `["string","null"]`), additionalProperties false, no minLength/pattern/minimum/format, max 100 properties, 5 nesting levels. Tool descriptions max 1,024 chars [V].
4. Quota pools [V]: Global Standard quota is per subscription, per model+version, shared across regions and resources. Two different models (gpt-4.1-mini + another) are separate pools, no contention. Two deployments of the same model share one pool. Max 32 deployments per resource. Tier 0 cannot request increases.
5. Tier 0 [V]: only gpt-4.1-mini (200/200K), o4-mini (100/100K), gpt-5-mini (0), embeddings. Everything else needs Tier 1.
6. Latency: official OpenAI claim only "gpt-5.4-mini more than 2x faster than GPT-5 mini", simulated offline [V]. AA numbers above are 3P.
7. Benchmarks gaps: BFCL v3/v4, ComplexFuncBench not found for any candidate. tau2-bench Telecom is saturated (92-99%), weak discriminator. gpt-6-luna and gpt-4.1-nano have no tool benchmark found.

## Cost per typical turn [E]
Assumption: 3 round trips, input 3.0k, 3.5k, 4.0k = about 10.5k tokens (use 10k), output 300, no reasoning tokens (effort none). Cached case: round trips 2-3 reuse the 3k prefix (6.5k cached, automatic caching for prompts >= 1,024 tokens, E).

| Model | No cache | With cache |
|---|---|---|
| gpt-6-luna | $0.0012 | $0.0006 |
| claude-haiku-5-5 | $0.0012 | n/a |
| gpt-4.1-nano | $0.0011 | about $0.0006 |
| gpt-5.4-nano | $0.0024 | $0.0012 |
| gpt-5.6-luna | $0.0024 | $0.0012 |
| gpt-4.1-mini | $0.0045 | $0.0025 |
| gpt-5.4-mini | $0.0089 | $0.0045 |
| o4-mini | about $0.012 + reasoning tokens [U] | |

1,000 turns: $0.6 to $9. Cost is not a deciding factor; reliability and latency are.

## Latency estimate [E]
3 sequential round trips x (TTFT about 1 s + tool-call JSON about 60 tokens at 150 tok/s about 0.4 s) + final answer 100 tokens: about 4-5 s for gpt-5.4-mini with effort none; gpt-4.1-mini about 6-7 s at AA's 1.8 s TTFT / 59 tok/s (AA number may be old; measure). Stream the final answer to cut perceived latency. Reasoning effort low/medium adds seconds; avoid for this task.

## Recommendation
- Primary: **gpt-5.4-mini**, `reasoning_effort: "none"`, Chat Completions (no GPT-6/5.6 restriction), strict: true, parallel_tool_calls: false, Tier 1 required. Best-evidenced tool benchmarks of the candidates (MCP Atlas 57.7, Toolathlon 42.9, tau2 93.4 at xhigh), 2x faster than GPT-5 mini, about $0.009 per turn.
- Fallback today (Tier 0): **gpt-4.1-mini** (no reasoning latency, strict supported, same Azure resource, separate quota pool from any other model). tau2 Telecom 52.9% [3P] means expect more argument errors on multi-step; mitigate with Zod re-validation, a "current date is X" line in the system prompt, and returning ids in tool results.
- Cheap alternative: gpt-5.4-nano (tau2 92.5 vs 93.4, Toolathlon 35.5 vs 42.9, $0.0024) if mini is too slow/expensive. Supports parallel on Azure.
- Skip: gpt-6-luna / gpt-5.6-luna (Chat Completions needs effort none, 250 RPM at Tier 1, quota may need request, no tool benchmark found, AA non-reasoning index 9), o4-mini (reasoning latency), claude-haiku-5-5 (not allowed on student/trial).
- Same deployment pattern as the proof reviewer: one resource, deployments `gpt-4.1-mini` (vision) + `gpt-5.4-mini` (agent), separate env var AZURE_OPENAI_AGENT_DEPLOYMENT.

## What would change it
- Stuck at Tier 0 -> gpt-4.1-mini for both.
- Turns over 5 s in testing -> gpt-5.4-nano, or merge tools / reduce to 8 tools, or stream.
- Need parallel fan-out -> drop strict (validate with Zod instead) and set parallel_tool_calls true; 5.4-mini's Azure table lists no parallel support, so use gpt-5.4-nano or 4.1-mini then.
- Argument errors on 10-20 scripted prompts -> gpt-5.4-mini with effort low (adds latency) or gpt-5.4.
- If moving to Responses API (needed for gpt-6.x with reasoning) -> gpt-6-luna at effort low becomes viable on price ($0.0012) but TTFT 1.6 s per call.

## Sources
- Reasoning + tool restriction + feature tables: https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/reasoning
- Structured outputs / strict vs parallel: https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/structured-outputs
- Function calling (1,024 char limit): https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/function-calling
- Quota tiers and pools: https://learn.microsoft.com/en-us/azure/foundry/openai/quotas-limits and https://learn.microsoft.com/en-us/azure/foundry/foundry-models/quotas-limits
- OpenAI GPT-5.4 mini/nano benchmarks: https://openai.com/index/introducing-gpt-5-4-mini-and-nano/
- OpenAI pricing: https://developers.openai.com/api/docs/pricing ; models: https://developers.openai.com/api/docs/models/gpt-5.4-mini , https://developers.openai.com/api/docs/models/gpt-6-luna , https://developers.openai.com/api/docs/models/gpt-4.1-mini
- Artificial Analysis: https://artificialanalysis.ai/models/gpt-4-1-mini , https://artificialanalysis.ai/models/gpt-6-luna-non-reasoning , https://artificialanalysis.ai/models/gpt-5-4-mini-non-reasoning/providers
- Community report of 5.6 error on Azure: https://github.com/Gitlawb/openclaude/issues/1957
- gpt-4.1-nano price [3P]: https://nexos.ai/models/compare/gpt-4-1-mini-vs-gpt-4-1-nano/
- Haiku 5.5 price [3P]: https://llm-stats.com/blog/research/claude-haiku-5-5-launch
