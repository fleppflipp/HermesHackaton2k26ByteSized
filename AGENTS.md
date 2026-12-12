# Repository instructions

The root `README.md` defines Prezent's digital wellbeing product scope. The Express backend lives in `backend/`. Follow `application/AGENTS.md` for Expo and React Native work in `application/`. Android is the mobile MVP target.

## Backend

- Use Node.js 24 and npm. Commit `backend/package-lock.json` with dependency changes. Run `npm run check` from `backend/` before finishing backend changes. It runs lint, type checking, and the build in that order.
- Keep source in `backend/src/`. Use strict TypeScript with NodeNext ESM, `.js` extensions on relative imports, and `import type` for type-only imports. Follow the backend ESLint and Prettier configuration.
- Compose Express in `app.ts`. Keep environment loading, MongoDB startup, and HTTP listening in `index.ts`. Add configuration in `config/` and document supported variables in `.env.example` with sample values. Keep local `.env` files and credentials out of Git.
- Mount feature routers at `/api/<resource>`. Routers register paths and middleware. Controllers validate request data with Zod schemas in `validators/`, call services, and shape HTTP responses. Services own business rules and persistence operations and receive typed values independent of Express. Put Mongoose schemas and query indexes in `models/` and shared domain or service types in `types/`.
- Use `AppError` for expected application errors. The central error middleware returns `{ error, code }` and logs unexpected failures. Use Pino for logging and keep credentials, proof contents, and precise user locations out of logs.
- Keep spendable screen-time balance mutations idempotent via unique-indexed `ScreenTimeTransaction` ledger entries paired with atomic `ScreenTimeBalance` updates (so they work on standalone MongoDB without multi-document transactions). Balances carry over across days and may go negative as debt.

## Push notifications

- Register Expo push tokens with authenticated `PUT /api/push/token` and bind each token to the current user and session. The worker rechecks session validity and group membership before delivery. Sign-out removes registrations for the revoked sessions. Keep device tokens out of logs.
- Queue review requests for eligible members after proof passes AI, final approval after reward credit, and final proof rejection for the submitter. Notify the affected member when an applied usage debit crosses a positive balance to zero or below. Deduplicate per event and device, and recheck event freshness before sending. Keep app names, proof details, and precise locations out of notification payloads. Logged usage remains in group statistics; do not enqueue usage alerts.
- Keep Expo delivery in `backend/src/services/push.service.ts`. Preserve the MongoDB job lease, receipt polling, retry backoff, and expiry. Return a rate-limited receipt to the send queue for a delayed resend. Remove invalid registrations on `DeviceNotRegistered`.
- Run `npm test` from `backend/` after push changes. `backend/test/push.test.js` uses MongoDB and simulated Expo responses to exercise routing, deduplication, sign-out, and retries. Follow `application/AGENTS.md` for on-device delivery and tap verification.

## Product scope

- Require proof for each task completion. Supported proof includes video, screen recordings, screenshots, and step counts. AI reviews the proof by default. Groups can also require a configurable number of member approvals before completion counts toward earned screen time.
- Keep personal tasks and rules scoped to the user's account in solo mode. Keep group rules, reviews, and statistics scoped to members of the relevant group. Apply location rules only to the members selected for that rule. Evaluate togetherness rules within the group when members are in the same place.
- Preserve each rule's configured behavior. Blocking is enforced by the mobile application. Logging rules record qualifying usage for group statistics. Apply these rules within the affected account or group.
- Treat spendable screen time as a server-owned balance per member and scope. Solo uses a private task space. Final task approval credits the balance, and eligible app usage debits it. A balance can be negative and carries across days. Keep it separate from the device's daily usage and the group's date-filtered statistics.
- The helper assistant (`/api/assistant`) acts only as the signed-in user through the existing services. Reads run immediately. Writes are proposed and run only after the user confirms. It uses its own deployment env var (`AZURE_OPENAI_AGENT_DEPLOYMENT`), separate from the proof reviewer.
- Mobile syncs measured usage on Today or Balance loads/resumes and background rule updates. Android projects the latest server balance against subsequent measured usage to enforce in-session cutoff; it never changes the server ledger locally. Block policies return the member to Home when time expires; Log policies notify without blocking.

## Agent setup (run once after pulling)

### Expo skills
Use these Expo skills for work in `application/`: `expo-overview` (start here; routes to the others), `expo-native-ui` (native-looking screens), `expo-design-system` (shared theme tokens and components), `expo-router` (navigation, tabs, sheets), `expo-data-fetching` (calls to the backend), `expo-animation` (motion and haptics), `expo-dev-client` (development builds for native code such as app blocking), and `expo-ui` (native pickers, toggles and forms). Skip the `eas-*` skills; they need paid EAS services.

- Codex reads skills from `.agents/skills/`, which is in the repo. If they are missing, restore them from `skills-lock.json`: `npx skills@latest install`. To install only the skills above: `npx skills@latest add expo/skills --skill expo-overview expo-native-ui expo-design-system expo-router expo-data-fetching expo-animation expo-dev-client expo-ui --agent codex -y`
- Claude Code reads skills from `.claude/skills/`, which is in the repo. Nothing to install.

### mobile-mcp (Android screenshots and taps for the agent)
`mobile-mcp` lets the agent screenshot, inspect and tap the app on an Android emulator or phone. Pin version `1.0.20`; `1.0.21` crashes on start (`Cannot find module 'hono/ws'`).

- Requires Android SDK platform-tools and a running emulator or a USB-debugging phone. If `adb` is absent from `PATH`, check the SDK's `platform-tools` directory.
- Codex: `codex mcp add mobile-mcp -- npx -y @mobilenext/mobile-mcp@1.0.20`, or add this to `~/.codex/config.toml`:
  ```toml
  [mcp_servers.mobile-mcp]
  command = "npx"
  args = ["-y", "@mobilenext/mobile-mcp@1.0.20"]
  ```
- Claude Code: configured in `.mcp.json`; approve it when Claude Code prompts on first start.

## Code rules (no dead code)

- YAGNI: no speculative abstractions, base classes, config options or "future" hooks.
- No unused imports, params, variables or functions. Delete code; never comment it out.
- Check for an existing function before writing a new one.
- Prefer editing existing files to creating new ones; keep one module until it hurts.
- Prefer libraries and hosted/pretrained AI over custom code.
- Never guess library APIs. Check current docs for fast-moving libraries.
- No scope creep: build what the task asks, nothing "for later".
