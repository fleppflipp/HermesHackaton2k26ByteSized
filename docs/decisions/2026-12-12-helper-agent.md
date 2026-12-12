# Decision: helper agent (backend), model and design

Date: 2026-12-12. Status: accepted by the user. Research: `docs/research/helper-agent-models.md`, `docs/research/azure-foundry-proof-review-models.md`.

## D1. Model: share the reviewer's model or use a separate one?
Constraint: the Azure subscription is on the free tier (Tier 0). Only `gpt-4.1-mini` (200 RPM / 200K TPM) and `o4-mini` (100 RPM / 100K TPM) can be deployed there [V].

| Option | Pros | Cons |
|---|---|---|
| **`gpt-4.1-mini` for both, separate env var `AZURE_OPENAI_AGENT_DEPLOYMENT`** | Already deployed. Fast: no reasoning, about 1.5-2 s per call. Supports strict tools. A one-line env change swaps the model later | Weaker at multi-step tool use (τ2 Telecom 52.9% [3P]). Reviews and chat share one quota pool |
| `gpt-4.1-mini` reviewer + `o4-mini` agent | Separate quota pools [V], so chat cannot starve proof reviews. A reasoning model is usually better at planning | Reasoning makes each call slower, several seconds. Only 100K TPM. No published tool benchmark found |
| `gpt-5.4-mini` agent (paid Tier 1) | Best evidence for tool use (τ2 93.4%, MCP Atlas 57.7% [V]). Separate quota pool | Not deployable on the free tier |

**Choice:** use `gpt-4.1-mini` for both on the free tier, read from its own env var. The design makes the weaker model's job small:
- **One write tool:** a single `propose_actions` call holds every write step.
- **Server-side checks:** every argument is re-checked with the existing Zod validators and service rules.
- **Errors go back to the model:** a failed check is returned to the model so it can fix the call.
- **Call cap:** at most 6 model calls per user message.

**Would change:**
- If 10-20 scripted prompts show wrong IDs or dates, switch the agent to `o4-mini` (env change only).
- On a paid tier, switch the agent to `gpt-5.4-mini`.
- Never send `reasoning_effort` or `temperature`: `gpt-4.1-mini` rejects `reasoning_effort`.

## D2. How the agent acts
- The LLM never calls HTTP. It returns tool calls. The backend validates them and calls the same service functions as the REST controllers, always with the authenticated user's ID.
- Reads (`list_my_groups`, `get_group`, `get_group_stats`) run immediately.
- Writes are confirmed first:
  - `propose_actions` validates all steps and saves one pending `AssistantAction` (TTL 15 min). It returns no other result.
  - `POST /api/assistant/actions/:id/confirm` claims the action atomically and runs the steps in order.
- Invites are the existing invite link, because there are no per-person invites. Tasks stay group-wide.
- "Block an app until the task is done" maps to the task's existing `pendingAppPolicy`.
- Strict tools require `parallel_tool_calls: false` on Azure [V].

## D3. Loop limit
The cap is 6 model calls per user message. This is our own limit, not an Azure one. It covers the deepest realistic read (list groups, get group, stats, answer) plus one self-correction and one spare call. It bounds latency to about 12 s and token use to about 30K per message.
