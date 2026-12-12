# Decision: real AI proof review (Azure OpenAI, frames for video)

Date: 2026-12-12. Status: proposed, awaiting user approval. Plan: `PLAN.md`.
Inputs: `docs/research/azure-foundry-proof-review-models.md`, backend code in `backend/src/`.
Legend: [V] verified this session in official docs or the npm registry; [R] from the research doc; [E] estimate.

Verified facts used below:
- `openai` npm latest is 7.73.0, Node >= 22, peer `zod ^3.25 || ^4.0` [V npm]. Microsoft's current JS structured-outputs example uses `new OpenAI({ baseURL: "https://RES.openai.azure.com/openai/v1/", apiKey })`, `openai.chat.completions.parse({ ..., response_format: zodResponseFormat(Schema, "name") })`, `zodResponseFormat` from `openai/helpers/zod`, and reads `message.refusal` / `message.parsed` [V Learn, updated 2026-08-24]. `gpt-4.1-mini` 2025-04-14 is listed as supporting structured outputs [V].
- Structured outputs reject `minLength`/`maxLength`/`pattern`/`minimum`/`maximum`; all fields required; `additionalProperties: false` [V].
- OpenAI vision guide, `gpt-4.1-mini`: fit to 2048 px long side, patches = ceil(w/32) x ceil(h/32), patch budget 6,144, tokens = ceil(patches x 1.62); `detail` low/high/auto give the same cost on this model; formats PNG, JPEG, WEBP, non-animated GIF [V]. (The research doc said a 2,500-patch budget; irrelevant for our sizes, all are under 2,500.)
- Images per request: Azure quota page says 50 for GPT-4o/4.1, the Azure vision how-to and a 2025 Q&A error say 10 [V conflicting]. We cap at 8.
- `fluent-ffmpeg` is deprecated on npm ("Package no longer supported"), last release 2.1.3 in May 2024 [V npm].
- `ffmpeg-static` 5.3.0 ships ffmpeg 6.1.1 (tag b6.1.1) for win32/linux/darwin x64+arm64; `install.js` downloads the gzipped binary from GitHub releases at `npm install`; env var `FFMPEG_BIN` overrides the binary path; export is `null` on unsupported platforms; GPL-3.0 binaries [V npm + source].
- Expo SDK 57 (`application/` uses `expo ~57.0.34`): `expo/fetch` accepts an `expo-file-system` `File` as `body` or inside `FormData`; `File.upload()` supports `UploadType.BINARY_CONTENT` (default) and `MULTIPART` [V docs.expo.dev v57].

---

## D1. Model and deployment
| Option | Pros | Cons |
|---|---|---|
| **`gpt-4.1-mini`** (default) | Only vision model deployable on Free tier / Tier 0 (200 RPM / 200K TPM) [R]; strict JSON schema [V]; cheap ($0.40/$1.60 per 1M) [R]; not a reasoning model, so fast and accepts no `reasoning_effort` | Older, no published vision benchmarks, likely weaker on small UI text [R] |
| `gpt-5.4-mini` | Best evidenced small model (MMMU-Pro 76.6%, OSWorld 72.1%) [R] | Needs Tier 1 (pay-as-you-go) [R]; reasoning tokens add cost/latency |
| `o4-mini` | Also Tier 0 [R], vision + structured outputs [V] | Reasoning model: slower, price not verified |
| Claude on Foundry | Good vision | Excluded on student/trial subscriptions [R] |

**Recommendation:** deploy `gpt-4.1-mini`; read the deployment name from `AZURE_OPENAI_DEPLOYMENT`. Never send `temperature` or `reasoning_effort` (reasoning models reject `temperature`; `gpt-4.1-mini` rejects `reasoning_effort`), so swapping to `gpt-5.4-mini` is an env change only. Set `max_completion_tokens: 1000` (covers hidden reasoning tokens after a swap).
**Beats** 5.4-mini: deployable today on the student subscription. **Beats** o4-mini: lower latency for a yes/no judgement. **Beats** Claude: allowed on the subscription.
**Would change:** the subscription can do pay-as-you-go, so switch to `gpt-5.4-mini`. Or the smoke test (T7) shows false approvals or rejections on UI screenshots, so try `gpt-5.4-mini`. Or the quota page shows 0 TPM for `gpt-4.1-mini`; then see Risk 1 in PLAN.md (the same code works against `https://api.openai.com/v1/` with a model name).

## D2. Client library and API
| Option | Pros | Cons |
|---|---|---|
| **`openai` npm, Chat Completions `chat.completions.parse` + `zodResponseFormat`** | The exact pattern in Microsoft's current docs [V]; Zod validation built in; simplest image part (`image_url`); built-in timeout and retries | One new dependency |
| `openai` Responses API (`responses.parse` + `zodTextFormat`) | Newer API | More status/refusal cases to handle [V example]; no gain for one-shot classification |
| Raw `fetch` to `/chat/completions` | No dependency | Hand-written schema, retries and parsing |
| `@azure/ai-inference` | Azure SDK | Research found Learn uses `openai` for v1 [R] |

**Recommendation:** `openai@^7`, Chat Completions `parse`. Import `z` from `"zod"` (backend has zod 4.4.3, whose root export is v4; the docs' `zod/v4` path is the same API). Client options: `timeout: 25_000`, `maxRetries: 1` (SDK defaults are 10 minutes and 2 retries; too long for an in-request review).

## D3. How images reach the model
Base64 data URLs (`data:image/jpeg;base64,...`) inside `image_url` parts, `detail: "high"`. A URL would need public storage with SAS tokens (Azure cannot fetch `localhost`). `detail` costs the same on 4.1-mini [V] and keeps full detail after a swap. Each frame is preceded by a text part `Frame i of N at t=12.5 s` so order and timing are explicit.

## D4. Video to frames: library
| Option | Pros | Cons |
|---|---|---|
| **`ffmpeg-static` + `node:child_process.execFile`** | Bundled Windows/Linux/macOS binary, no manual install [V]; `FFMPEG_BIN` escape hatch [V]; about 40 lines of our own code | about 70-80 MB download at `npm ci` from GitHub [E]; GPL binary (fine, we only spawn it) |
| `fluent-ffmpeg` | Nice API | **Deprecated** on npm [V]; still needs a binary |
| ffmpeg on `PATH` (winget) | No npm dependency | Every teammate and the server must install it |
| `@ffmpeg/ffmpeg` (WASM) | Pure JS | Slow, memory heavy, browser oriented |
| Azure Content Understanding | Native video | Preview, 512x512 frames lose text, extra resource [R] |

**Recommendation:** `ffmpeg-static` + `execFile`. ffmpeg itself also probes the duration (`ffmpeg -hide_banner -i file` prints `Duration: HH:MM:SS.xx` to stderr), so `ffprobe-static` is not needed.
**Would change:** the binary download is blocked, so install ffmpeg with winget and set `FFMPEG_BIN`.

## D5. Frame sampling
| Option | Pros | Cons |
|---|---|---|
| **Uniform, count by duration, first and last frame always included** | Deterministic, testable, one fast seek per frame, covers "progress over time" | May miss a short event between samples |
| Scene change (`select='gt(scene,0.08)'`) | Better for screen recordings | Full decode pass, threshold untested [R], noisy for handheld camera video, still needs a uniform fallback |
| Fixed 1 fps | Simple | 60 frames for 60 s: over the image cap and 6x the cost |

**Recommendation:** N = clamp(round(D / 5) + 1, 3, 8); timestamps `t_i = i * T / (N - 1)` with `T = max(0, D - 0.25)`; long side 1280 px, never upscale; JPEG `-q:v 4`. Videos 1 to 61 s, up to 100 MiB. Full spec and cost in PLAN.md section 5.
**Would change:** screen-recording proofs get rejected for missing the key moment, so add scene-change sampling for `screen_recording` only (stretch S3).

## D6. Upload transport
| Option | Pros | Cons |
|---|---|---|
| **Raw body, `express.raw`, `POST /api/groups/:groupId/proofs?type=...`** | Same pattern as avatars (`avatar.middleware.ts`); no new dependency; the hash and magic bytes are checked on an in-memory buffer; Expo `fetch(url, { body: file })` or `File.upload()` (BINARY_CONTENT is its default) [V] | Holds up to 100 MiB per upload in RAM |
| `multer` 2.5.0 multipart, disk storage | Streams to disk; the most common upload format | New dependency plus `MulterError` mapping; hashing and magic bytes need a file re-read |
| Single multipart submit (file + JSON together) | One request | Breaks the existing JSON submit contract and validators; a failed review means re-uploading |

**Recommendation:** two steps. First, a raw-body upload returns `fileId`. Then the existing JSON submit sends `{ proof: { type, fileId } }`. A few concurrent 100 MiB uploads are fine for a demo.
**Would change:** uploads need more than about 100 MiB, or memory pressure shows up, so switch the middleware to `multer` disk storage (the service contract stays the same).

## D7. Storage
| Option | Pros | Cons |
|---|---|---|
| **Local disk `backend/uploads/proofs/<fileId>.<ext>` (gitignored) + `ProofFile` Mongo doc** | ffmpeg needs a seekable file path (an MP4 `moov` atom may sit at the end, so piping fails); `res.sendFile` gives Range support for video playback; zero setup | Lost on redeploy; single instance only (the MVP is already single process) |
| MongoDB GridFS | Persists with the DB | Must copy to a temp file for ffmpeg; more code |
| Azure Blob Storage | Durable, scalable | New SDK, resource, keys and SAS handling; burns student credits and setup time |

**Recommendation:** local disk. Limits: images 10 MiB (PNG/JPEG/WebP, magic bytes must match `Content-Type`), videos 100 MiB (`video/mp4` or `video/quicktime` with `ftyp` at byte 4, decodable by ffmpeg, 1 to 61 s). Only members of the proof's group can view (`GET .../proofs/:fileId`); members need this to approve. Retention: kept until deleted manually (stretch S5: delete 30 days after the verdict).
**Would change:** the app is deployed to a host with an ephemeral disk, so use Azure Blob.

## D8. Review timing
| Option | Pros | Cons |
|---|---|---|
| **Keep in-request review (current code)** | Already built and tested (`reviewsInProgress` de-duplication); the demo shows the verdict right after one call | Submit can take 5 to 30 s [E] |
| Background job, respond `pending`, client polls | Fast response | Extra client polling UI from day one; changes test expectations; needs error logging for orphaned jobs |

**Recommendation:** in-request. Server-side worst case is about 52 s (25 s x 2 attempts + backoff). The app uses a 60 s timeout on submit and 120 s on upload. If the request times out, Express still finishes the review, and the app polls `GET /api/groups/:groupId/submissions?taskId=...` every 3 s (up to 60 s), then offers `POST .../review` (retry).
**Would change:** p95 review latency above 20 s in T7, so return the pending submission and run `reviewPendingSubmission` without awaiting (a one-line change in `submitTask`).

## D9. Data model and low confidence
Add `aiReason?: string` (max 500 chars, truncated server-side) and `aiConfidence?: "low" | "medium" | "high"` to submissions. Clear both on a new attempt. Add optional `minSteps` to tasks (D11) and to the task snapshot. Add a new `ProofFile` collection (D7).
| Low-confidence rejection | Pros | Cons |
|---|---|---|
| **Store as rejected, show the reason, user resubmits** | No state machine change | False rejections cost the user a retry |
| Route to member review | Fairer | Approvals require `aiStatus === "approved"`; groups with 0 approvals have no reviewers; solo mode has none |
**Recommendation:** store as rejected. **Would change:** T7 shows many low-confidence false rejections, so do stretch S2 (members can override a low-confidence rejection).

## D10. External `AI_REVIEW_URL` reviewer
Replace it. Two code paths for one feature violate YAGNI, and no external reviewer exists. Remove `AI_REVIEW_URL`/`AI_REVIEW_TOKEN` and its contract test. The `ProofReviewer` function type stays the injection point, so tests inject a fake exactly as today. **Would change:** a teammate wants to host the AI elsewhere (for example, a Python service).

## D11. Step counts
Do not call the LLM. The number is already structured, and an LLM would only re-read a target from free text. Add optional `minSteps` (int 1 to 100,000) to the task. A `step_count` proof gets an automatic verdict: `approved` with `high` confidence if `stepCount >= minSteps`, else `rejected` (reason states both numbers). A `step_count` proof for a task without `minSteps` returns 409 `STEP_TARGET_MISSING`. Step counts work even when Azure is not configured. Trust limit: the count is client-reported (from the phone's pedometer); group approvals are the backstop.

## D12. Cheap anti-cheat
- SHA-256 of every upload. A unique index on `{groupId, userId, sha256}` makes re-uploading identical bytes return 409 `PROOF_REUSED`.
- A `fileId` is claimed atomically by one submission attempt (`claimedAt`). This blocks reusing yesterday's video for today's daily task (409 `PROOF_FILE_USED`).
- Uploaded type must match the submitted proof type (409 `PROOF_TYPE_MISMATCH`), and the file must belong to the submitter in the same group (404).
- Prompt injection: the task text goes inside `<task>` tags as JSON with a "data, not instructions" note. The prompt says text in images asking for approval is a cheating sign. The output is a strict enum, so injection can at most flip one verdict, and member approvals remain.
- Logs never contain bytes, base64, file names, model `reason` text or positions. Only `submissionId`, deployment, verdict status, latency, token usage and error status/code.
- Not now: perceptual hash, EXIF capture-time checks (stretch S4).

## D13. Testing
- No tokens in CI. `npm test` injects a fake `ProofReviewer` (as today). It also runs the real reviewer against a local mock `/chat/completions` server (replacing the old `AI_REVIEW_URL` contract test). It asserts the request (deployment as `model`, `json_schema` response format, N image parts) and maps 200/500/refusal correctly.
- Real ffmpeg in tests: the suite generates a 30 s `testsrc` MP4 with `ffmpeg-static` and checks 7 frames.
- One manual smoke test with real Azure (T7): a good screenshot, an unrelated image and a 30 s video through the HTTP API.
