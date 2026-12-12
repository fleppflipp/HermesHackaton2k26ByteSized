# Project: Digital Wellbeing App

**Hackathon theme:** Digital wellbeing

## Application description

An application for friend groups, though it can also be used alone. It focuses on digital wellbeing: helping you complete your daily tasks without your phone distracting you and pulling your attention away from them.

**Screen time is earned and lost** based on completing tasks that you choose. **Every completion must be proven**: by video, screen recording, screenshot or step count. By default an AI reviews the proof and accepts or rejects it, depending on whether it judges that the proof satisfies the task.

You can **create groups** and join them with your friends. In a group you can set your own rules and settings:
- how much screen time completing a given task earns (how many minutes/hours);
- whether the AI's approval is enough for a task to count as accepted, or whether at least N members of the group must also approve it;
- whether certain apps stay **locked** for the user until a task is completed, so they can't use them, or a looser rule that only **flags** that the user didn't complete the task but used their phone anyway, without actually locking the apps.

Every group configures its settings and rules however it wants.

**Togetherness rule:** a group can set a rule that when several members of the group are in the same place (for example a room or a hall), certain apps (for example Instagram or TikTok) are blocked. Members can't be on their phones then, which encourages them to socialize.

**Location rules:** a group can also set rules that apply when a member is at a given location, banning certain apps there. For example, set the university's location and say that certain members may not use TikTok there. The rule applies only to the members it was set for, for example those who attend that university. This also allows setting each member's own workplace and putting rules on it. For such a rule the group can choose between:
- **blocking** the app completely there, or
- **logging**: if the member uses the app, the usage is collected and shown as a statistic such as "member X used app Z for Y hours at the university". This feeds a **"wall of shame"** that belongs to the group.

**Group statistics:** in a group you can view statistics about the members: how much screen time they have, in which apps, and how many tasks they completed.

**Solo mode:** used alone, you can still set your own account-level rules. The AI reviews whether a task was completed and approves or rejects it. In this case rules are set at the account level, not on a group.

## Run the Android app locally

Use JDK 17 ([Expo setup guide](https://docs.expo.dev/get-started/set-up-your-environment/))
or JDK 21 for local Android builds. JDK 25
causes the native CMake configuration to fail with
`WARNING: A restricted method in java.lang.System has been called`.

Set `JAVA_HOME` to your JDK directory and `ANDROID_HOME` to your Android SDK
directory in `application/.env.local`. Expo loads these project-local settings
when running the app. For example, on Windows (replace the paths with yours):

```dotenv
JAVA_HOME="C:/path/to/jdk-21"
GRADLE_OPTS='-Dorg.gradle.java.home="C:/path/to/jdk-21"'
ANDROID_HOME="C:/Users/your-name/AppData/Local/Android/Sdk"
```

With an Android emulator running or a USB-debugging device connected:

```sh
cd application
npm ci
npm run android
```

`GRADLE_OPTS` pins the Gradle JVM even if the shell already defines `JAVA_HOME`
for another Java version. Existing shell variables take precedence over Expo's
`.env.local` values; update the shell too if it already defines `GRADLE_OPTS`.

Keep `.env.local` out of Git. For Android Studio builds or direct Gradle commands,
also set these environment variables in the launching shell; those tools do not
load Expo's `.env.local` file.

## Run the backend locally

Use Node.js 24 and a running MongoDB instance. From the repository root, install the backend dependencies and copy the example environment file.

```sh
cd backend
npm ci
cp .env.example .env
npm run dev
```

On PowerShell, use `Copy-Item .env.example .env` to copy the file. Set `MONGO_URI` in `.env` if MongoDB uses a different address. The server starts listening after it connects to MongoDB.

`GET http://localhost:8080/api/health` returns `{"status":"ok"}` while the server is running. Run `npm run check` in `backend/` to lint, type-check, and build. Run `npm start` to start the compiled server. Set `NODE_ENV=production` when running with an `npm ci --omit=dev` installation.

### Social MVP API

The social routes are available in development and test mode. Create a local profile with `POST /api/users` and `{"displayName":"Alex"}`, then use its returned `id` in the `X-User-Id` header for group and profile changes. This header selects a local test profile. Group reads and activity require membership, and group settings, task definitions, and invites require ownership.

| Method and path | Behavior |
| --- | --- |
| `GET /api/users/:userId`, `PUT /api/users/me` | Read a display profile or update your display name. |
| `GET /api/users/:userId/avatar`, `PUT /api/users/me/avatar` | Read or upload a profile image. Group images use `GET` and `PUT /api/groups/:groupId/avatar`. Upload PNG, JPEG, or WebP as a raw request body with the matching content type. The limit is 256 KiB. |
| `GET /api/groups`, `POST /api/groups` | List your groups or create a group with `name` and an optional `description`. |
| `GET /api/groups/:groupId`, `PUT /api/groups/:groupId` | Read group details or replace the name and description. |
| `POST /api/groups/:groupId/invite`, `DELETE /api/groups/:groupId/invite` | Issue a reusable token valid for 24 hours or revoke it. Issuing a token replaces the previous one. |
| `POST /api/groups/join` | Join a group with `{"token":"…"}`. |
| `POST /api/groups/:groupId/tasks`, `PUT /api/groups/:groupId/tasks/:taskId` | Configure a task with `title`, `description`, `rewardMinutes`, and optional `minMemberApprovals`, `cadence`, `enabled`, and `pendingAppPolicy`. |
| `POST /api/groups/:groupId/tasks/:taskId/submissions`, `GET /api/groups/:groupId/submissions` | Submit a proof or list recent group submissions. |
| `POST /api/groups/:groupId/submissions/:submissionId/review`, `POST /api/groups/:groupId/submissions/:submissionId/approvals` | Retry a pending AI review or approve a specific proof with `{"attempt":2}`. |
| `POST /api/groups/:groupId/rules`, `PUT /api/groups/:groupId/rules/:ruleId` | Configure group location and togetherness rules. |
| `POST /api/groups/:groupId/rules/evaluate` | Get current block and log decisions for the calling member. Send an optional `position` with `latitude` and `longitude`. |
| `POST /api/groups/:groupId/usage`, `GET /api/groups/:groupId/stats` | Record app usage or read per-member totals and the wall of shame. Statistics accept optional ISO timestamps `from` (inclusive) and `to` (exclusive). |

Task cadence defaults to `once`. Daily tasks use UTC calendar days. Proof is required for every submission. Send `{"proof":{"type":"step_count","stepCount":1200}}` or use `video`, `screen_recording`, or `screenshot` with a `fileId` known to the proof reviewer. Invite enough members before setting a nonzero approval threshold. The task reward and threshold are captured with each proof attempt. A member can retry a rejected attempt and a group counts each member's completed occurrence once.

Set `AI_REVIEW_URL` to connect a proof reviewer and optionally set `AI_REVIEW_TOKEN` for its bearer token. The backend posts a JSON object with `task` and `proof` and expects `{"status":"approved"}` or `{"status":"rejected"}`. A submission stays pending when the reviewer is unavailable. Positive AI review and the required number of distinct approvals from other members earn the reward.

A location rule has a `name`, `type: "location"`, an `effect` of `"block"` or `"log"`, `appIds`, and `config: { position, radiusMeters, userIds }`. A togetherness rule has `type: "togetherness"`, `effect: "block"` and `config: { radiusMeters, minMembers }`. Members report their own positions through rule evaluation. The MVP runs in one server process. Presence expires after 90 seconds and resets on restart. The mobile app enforces the returned blocks.

Usage accepts `eventId`, `appId`, `startedAt`, `durationSeconds`, and an optional position for the reported usage. Split intervals when the location, policy, or task completion changes. Retries reuse the same event ID. Usage that started before the latest group policy edit still counts toward screen time and carries `policyEvaluated: false`. Stats group events by their start time and include the location wall of shame and `pendingTaskUsage`. The MVP reports earned minutes and actual usage. A spendable time balance and enforcement based on that balance are deferred.

Run `npm test` from `backend/` with MongoDB running. Set `TEST_MONGO_URI` if the test server uses an address other than `mongodb://127.0.0.1:27017`. The suite creates and removes its own test database.
