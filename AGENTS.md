# Repository instructions

The root `README.md` defines the Digital Wellbeing app's product scope. The Express backend lives in `backend/`. Follow `application/AGENTS.md` for Expo and React Native work in `application/`.

## Backend

- Use Node.js 24 and npm. Commit `backend/package-lock.json` with dependency changes. Run `npm run check` from `backend/` before finishing backend changes. It runs lint, type checking, and the build in that order.
- Keep source in `backend/src/`. Use strict TypeScript with NodeNext ESM, `.js` extensions on relative imports, and `import type` for type-only imports. Follow the backend ESLint and Prettier configuration.
- Compose Express in `app.ts`. Keep environment loading, MongoDB startup, and HTTP listening in `index.ts`. Add configuration in `config/` and document supported variables in `.env.example` with sample values. Keep local `.env` files and credentials out of Git.
- Mount feature routers at `/api/<resource>`. Routers register paths and middleware. Controllers validate request data with Zod schemas in `validators/`, call services, and shape HTTP responses. Services own business rules and persistence operations and receive typed values independent of Express. Put Mongoose schemas and query indexes in `models/` and shared domain or service types in `types/`.
- Use `AppError` for expected application errors. The central error middleware returns `{ error, code }` and logs unexpected failures. Use Pino for logging and keep credentials, proof contents, and precise user locations out of logs.

## Product scope

- Require proof for each task completion. Supported proof includes video, screen recordings, screenshots, and step counts. AI reviews the proof by default. Groups can also require a configurable number of member approvals before completion counts toward earned screen time.
- Keep personal tasks and rules scoped to the user's account in solo mode. Keep group rules, reviews, and statistics scoped to members of the relevant group. Apply location rules only to the members selected for that rule. Evaluate togetherness rules within the group when members are in the same place.
- Preserve each rule's configured behavior. Blocking is enforced by the mobile application. Logging rules record qualifying usage for group statistics. Apply these rules within the affected account or group.
