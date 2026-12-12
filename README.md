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

On PowerShell, use `Copy-Item .env.example .env` to copy the file. Set `MONGO_URI` in `.env` if MongoDB uses a different address. Set `GOOGLE_WEB_CLIENT_ID` to the same web client ID as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the app. In production, set `TRUST_PROXY_IP` to the HTTPS reverse proxy address. The server starts listening after it connects to MongoDB.

`GET http://localhost:8080/api/health` returns `{"status":"ok"}` while the server is running. Run `npm run check` in `backend/` to lint, type-check, and build. Run `npm start` to start the compiled server. Set `NODE_ENV=production` when running with an `npm ci --omit=dev` installation.

### Social MVP API

Send `Authorization: Bearer <sessionToken>` on social routes after Google sign-in. Group reads and activity require membership, and group settings, task definitions, and invites require ownership.

| Method and path | Behavior |
| --- | --- |
| `GET /api/users/:userId`, `PUT /api/users/me` | Read a display profile or update your display name. |
| `GET /api/users/:userId/avatar`, `PUT /api/users/me/avatar` | Read or upload a profile image. Group images use `GET` and `PUT /api/groups/:groupId/avatar`. Upload PNG, JPEG, or WebP as a raw request body with the matching content type. The limit is 256 KiB. |
| `GET /api/groups`, `POST /api/groups` | List your groups or create a group with `name` and an optional `description`. |
| `GET /api/groups/:groupId`, `PUT /api/groups/:groupId` | Read group details or replace the name and description. |
| `POST /api/groups/:groupId/invite`, `DELETE /api/groups/:groupId/invite` | Issue a reusable token valid for 24 hours or revoke it. Issuing a token replaces the previous one. |
| `POST /api/groups/join` | Join a group with `{"token":"…"}`. |
| `POST /api/groups/:groupId/tasks`, `PUT /api/groups/:groupId/tasks/:taskId` | Configure a task with `title`, `description`, `rewardMinutes`, and optional `minSteps` (1 to 100000, the target for step-count proof), `minMemberApprovals`, `cadence`, `enabled`, and `pendingAppPolicy`. |
| `POST /api/groups/:groupId/proofs?type=…`, `GET /api/groups/:groupId/proofs/:fileId` | Upload a screenshot, video or screen recording as a raw request body, then read it back as a member. |
| `POST /api/groups/:groupId/tasks/:taskId/submissions`, `GET /api/groups/:groupId/submissions` | Submit a proof or list recent group submissions. |
| `POST /api/groups/:groupId/submissions/:submissionId/review`, `POST /api/groups/:groupId/submissions/:submissionId/approvals` | Retry a pending AI review or approve a specific proof with `{"attempt":2}`. |
| `POST /api/groups/:groupId/rules`, `PUT /api/groups/:groupId/rules/:ruleId` | Configure group location and togetherness rules. |
| `POST /api/groups/:groupId/rules/evaluate` | Get current block and log decisions for the calling member. Send an optional `position` with `latitude` and `longitude`. |
| `POST /api/groups/:groupId/usage`, `GET /api/groups/:groupId/stats` | Record app usage or read per-member totals and the wall of shame. Statistics accept optional ISO timestamps `from` (inclusive) and `to` (exclusive). |
| `PUT /api/groups/:groupId/balance-policy`, `GET /api/groups/:groupId/balance`, `GET /api/groups/:groupId/balance/transactions` | Configure the group's spendable balance policy (`enabled`, `appIds`, `effect`, `startingBalanceMinutes`), read the calling member's current balance, or list recent balance transactions. |

Task cadence defaults to `once`. Daily tasks use UTC calendar days. Proof is required for every submission. Send `{"proof":{"type":"step_count","stepCount":1200}}` for a task that has `minSteps`, or `{"proof":{"type":"screenshot","fileId":"<24 hex>"}}` (also `video` or `screen_recording`) with a `fileId` returned by a proof upload. Invite enough members before setting a nonzero approval threshold. The task reward and threshold are captured with each proof attempt. A member can retry a rejected attempt and a group counts each member's completed occurrence once.

### Android push notifications

1. From `application/`, run `npx eas-cli@latest login` and `npx eas-cli@latest init` to link the Prezent Expo project. If the CLI prompts for a manual change, put the Expo project UUID in `expo.extra.eas.projectId` in `application/app.json`.
2. In Firebase Console, add an Android app with package `com.fuufs.hermeshackaton`. Save the downloaded `google-services.json` as `application/google-services.json`. Expo picks up this local file during prebuild.
3. Generate an FCM v1 service account key in Firebase. In the linked Expo project's **Credentials**, select the same Android application identifier and upload the key under **Service credentials → FCM V1 service account key**. Store the private key outside the repository. [Expo FCM v1 setup](https://docs.expo.dev/push-notifications/fcm-credentials/)
4. From `application/`, run `npx expo prebuild --platform android --no-clean` and `npm run android` with a connected Android device or emulator that supports Google Play services. The local development build can receive Expo push. [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/)
5. Sign in, open **Today**, select **Enable notifications**, and grant Android permission. Enable notifications on the devices of the relevant members to test review and final verdict delivery and on the affected member device to test balance depletion.

Proof ready for member review notifies eligible reviewers. Final approval and rejection notify the submitter, and tapping opens the exact submission. When a usage debit crosses a positive balance to zero or below, the affected member receives an alert opening the scoped Balance. Logged usage remains available in group statistics. Notification text omits app, proof, and precise location details.

The backend checks current session and group membership before delivery. A successful sign-out revokes the device registration. If the server cannot be reached at sign-out, the registration can receive notifications until that session expires. The worker retries temporary failures, checks Expo receipts after 15 minutes, and expires queued jobs after 24 hours. An ambiguous timeout after Expo accepts a request can cause a duplicate delivery. An alert can be missed if the server fails between saving the event and writing the push job.

### Mobile tasks and reviews

For a development build, set `EXPO_PUBLIC_API_URL=http://10.0.2.2:8080` (Android emulator) and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Google web client ID>` in `application/.env.local`. Run `npm ci` and rebuild with `npx expo run:android` from `application/` to include the native proof recorder, camera and video players. Keep Azure credentials exclusively in the backend.

Open **Tasks** from Today or the tab bar. Add a solo task or select a group. Owners can configure a reward, optional step target and required approvals. Select **Add proof** to record on Android, choose an existing file or enter a self-reported step count. Group members can inspect submitted proof before approving. Pull to refresh or retry a pending AI review. A rejected attempt needs fresh proof.

`PUT /api/groups/solo` returns the caller's private task space ID, creating it once. It uses the same task and proof endpoints, has no invites and is excluded from group lists. `GET /api/groups/:groupId/submissions?view=tasks` returns the caller's current daily and one-time submissions plus pending reviews, including earlier days.

### Recording proof on Android

Rebuild the development client after installing dependencies. For an existing generated Android project, run `npx expo prebuild --platform android --no-clean` before rebuilding. Expo Go lacks the local proof recorder.

- **Record video** captures up to ten minutes without sound. Longer clips are automatically shortened to 30 seconds on the phone.
- **Record screen** requests Android consent each time. Choose one app where supported. Capture starts after three seconds and stops after ten minutes or when stopped in Prezent or the recording notification. The silent export targets 30 seconds. Both camera and screen recordings are recompressed on-device, capped at 4 MiB, and report the duration measured from the exported MP4.

Review the local result before selecting **Submit proof**. Retake or discard removes the recorded draft. Existing files are sent unchanged. Group members can play submitted recordings. Camera and screen exports can include paired `originalDurationSeconds` and `speedMultiplier` query parameters. These are unverified and cannot establish time spent.

### Proof files and AI review

Upload media first, then submit it. `POST /api/groups/:groupId/proofs?type=screenshot|video|screen_recording` takes the raw file as the body with a matching `Content-Type`: `image/png`, `image/jpeg` or `image/webp` for `screenshot` (up to 10 MiB), and `video/mp4` or `video/quicktime` for the video types (up to 100 MiB, 1 to 60 seconds). It returns `201` with `fileId`, `type`, `mimeType`, `sizeBytes`, `url` and, for videos, `durationSeconds`. Group members can fetch the file from `GET /api/groups/:groupId/proofs/:fileId`. Files are stored in `backend/uploads/proofs/` (ignored by Git). Errors are `{ error, code }`: `400 VALIDATION_ERROR`, `403 GROUP_MEMBERSHIP_REQUIRED`, `409 PROOF_REUSED` (you already uploaded the same bytes in this group), `413 PAYLOAD_TOO_LARGE`, `415 INVALID_PROOF_FILE` (type not allowed or the content does not match), and `422 VIDEO_TOO_SHORT`, `VIDEO_TOO_LONG` or `UNREADABLE_VIDEO`.

A submission with a media proof fails with `404 PROOF_FILE_NOT_FOUND` (not your file or not in this group), `409 PROOF_TYPE_MISMATCH` or `409 PROOF_FILE_USED`. A file backs one submission. A step-count proof on a task without `minSteps` fails with `409 STEP_TARGET_MISSING`.

Step counts need no AI: the proof is approved when `stepCount` reaches the task's `minSteps`. Screenshots and videos are reviewed by an Azure OpenAI vision model. Videos are sampled into 3 to 8 evenly spaced frames with the bundled `ffmpeg-static`. The submission returns `aiStatus`, `aiReason` (one or two sentences) and `aiConfidence` (`low`, `medium` or `high`) once decided. A low-confidence verdict that is not conclusive is rejected. Review runs inside the submit request and can take about 10 seconds. If the model is unavailable or review is not configured, the submission stays `pending`. Poll `GET /api/groups/:groupId/submissions?taskId=` and use the review endpoint to retry. A positive AI review and the required number of distinct approvals from other members earn the reward.

Enable review by setting all three variables in `backend/.env` (see `.env.example`). Without them the server logs `AI proof review disabled` and media proofs stay pending.

| Variable | Example |
| --- | --- |
| `AZURE_OPENAI_ENDPOINT` | `https://YOUR-RESOURCE.openai.azure.com/openai/v1/` |
| `AZURE_OPENAI_API_KEY` | your Azure key |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-4.1-mini` (the deployment name) |

A location rule has a `name`, `type: "location"`, an `effect` of `"block"` or `"log"`, `appIds`, and `config: { bounds: { southWest: { latitude, longitude }, northEast: { latitude, longitude } }, userIds }` for a rectangular zone. The south-west coordinates must be strictly below the north-east coordinates; rectangles cannot cross the date line. The legacy circular `config: { position, radiusMeters, userIds }` is also supported. A togetherness rule has `type: "togetherness"`, `effect: "block"` and `config: { radiusMeters, minMembers }`. Members report their own positions through rule evaluation. The MVP runs in one server process. Presence expires after 90 seconds and resets on restart. The mobile app enforces the returned blocks.

In **Locations**, each group has a map and its location rules. Group owners select **Add blocked zone**, tap two opposite corners, select installed Android apps and affected group members, and save. Owners can edit or disable a rule; members see the rules that affect them. Overlapping group blocks are combined. Android Accessibility enforces blocks, and background location access keeps the existing rule sync running outside Prezent (approximately once a minute). The Locations screen also syncs on position updates and every 30 seconds while a position is available. Leaving a zone removes its block after the next successful evaluation; another matching rule can still block the same app.

Usage accepts `eventId`, `appId`, `startedAt`, `durationSeconds`, and an optional position for the reported usage. Split intervals when the location, policy, or task completion changes. Retries reuse the same event ID. Usage that started before the latest group policy edit still counts toward screen time and carries `policyEvaluated: false`. Stats group events by their start time and include the location wall of shame, `pendingTaskUsage`, and `balanceExceededUsage`. When `balancePolicy` is enabled on a group, approved tasks credit `rewardMinutes * 60` seconds and regulated app usage debits `durationSeconds` (carry-over balance, allowing negative debt). When a member's `balanceSeconds <= 0`, `POST /api/groups/:groupId/rules/evaluate` returns `source: "balance"` decisions (and blocks regulated apps when `effect` is `"block"`).

Android's **Wellbeing alerts** notification channel announces entry into a blocking location zone with the group, zone and affected app names, once per entry. It also announces when a scoped screen-time balance runs out. With Usage Access and Accessibility enabled, the blocker checks measured usage against the last synced server balance every second, returns to Home when a Block balance expires and prevents reopening the regulated apps. Log policies notify without blocking. The server balance and transaction ledger remain authoritative; local projections never credit or debit them. Balances sync on Today/Balance refresh and background location updates. A cached budget is valid for up to 24 hours without a successful sync. Notifications require Android notification permission; background zone updates require background location permission. Rebuild the Android development client after pulling native changes.

Run `npm test` from `backend/` with MongoDB running. Set `TEST_MONGO_URI` if the test server uses an address other than `mongodb://127.0.0.1:27017`. The suite creates and removes its own test database and proof files. It uses a fake reviewer and a local mock model server, never real Azure, and generates its test videos with `ffmpeg-static`.
