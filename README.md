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
