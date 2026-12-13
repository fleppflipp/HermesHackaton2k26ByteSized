# Prezent

Prezent is an Android app for digital wellbeing that helps you focus on the tasks you set for yourself. Completing those tasks earns screen time, and using the apps you choose to limit spends it. You can set your own rules in solo mode or create a group with friends.

- **Prove what you completed.** Submit a screenshot, video, screen recording, or step count. AI reviews screenshots and recordings, step counts are checked against the task's target, and groups can require a set number of member approvals before awarding time.
- **Decide when apps can interrupt.** Choose how much time each task earns and whether to block selected apps or simply log their use when a task is still pending or your balance runs out.
- **Set rules for places and time together.** A group can block or log app use at places like campus or work for selected members. It can also block distracting apps when enough members are together.
- **See how the group is doing.** Shared statistics show screen time by app, logged usage, and how many tasks each member completed.

## Features

### Today

<img src="docs/screenshots/today.png" width="220" align="right" alt="Today screen with screen time balance, streak tree and usage">

- **Screen time balance** for solo mode or the selected group. Approved tasks add minutes and use of the limited apps spends them. The balance carries over between days and can go negative.
- **Streak:** counts the days in a row with at least one approved task. The tree grows from a sprout to a full-grown tree over 20 days.
- **Used today:** this phone's screen time, measured with Android Usage Access.
- The **Search** badge opens the Pipi assistant from every tab.

<br clear="right">

### Tasks and proof

<img src="docs/screenshots/tasks.png" width="220" align="right" alt="Tasks screen with earned minutes and Add task">

- Add one-time or daily tasks with a screen-time reward, solo or in a group.
- Every completion needs proof: a camera video, a screen recording, a screenshot, or a step count.
- AI reviews screenshots and recordings. Groups can also require member approvals before the reward counts.
- Teammates see pending reviews, play the proof, and approve it.

<br clear="right">

### Groups and invites

<img src="docs/screenshots/groups.png" width="220" align="right" alt="Groups screen with group details and invites">

- Create a group with friends, a team, or family. The owner edits its name and description.
- Invite with a reusable link or token that is valid for 24 hours. Creating a new one replaces the old one, and the owner can revoke it.
- The member list shows who joined and when.

<br clear="right">

### Statistics and leaderboard

<img src="docs/screenshots/statistics.png" width="220" align="right" alt="Group statistics with the leaderboard">

- **My usage** shows your own screen time by app.
- **Group** shows the group's logged app usage for the selected period.
- The **leaderboard** ranks members by screen time balance. First place gets a crown and last place a thumbs-down. Tap a row to see that member's stats.

<br clear="right">

### Location rules

<img src="docs/screenshots/locations.png" width="220" align="right" alt="Locations map with a blocked library zone">

- Members can share their location with a group. It appears on an OpenStreetMap map until they stop sharing.
- The owner draws a blocked zone on the map, such as a library. They pick the apps to block and the members the rule applies to.
- Entering the zone sends a notification, and the selected apps are blocked there.
- **Togetherness rules** block apps when enough members are together, regardless of earned time.

<br clear="right">

### Personal rules and app blocking

<img src="docs/screenshots/personal-rules.png" width="220" align="right" alt="Personal rules with app blocking toggles">

- Choose installed apps to block for yourself.
- An Android Accessibility service watches the open app. It sends you Home or shows an "App Blocked" screen when a rule applies or your balance runs out.
- Log rules only record usage for the group statistics.

<br clear="right">

### Ask Pipi

<img src="docs/screenshots/ask-pipi.png" width="220" align="right" alt="Ask Pipi assistant chat">

- A chat assistant that answers questions about your groups and statistics.
- Pipi can also set up groups, tasks, and invites for you.
- It shows what it plans to do first, and nothing changes until you confirm. It can only do what you could do yourself.

<br clear="right">

## Technologies

- **Language** – TypeScript
- **Android app** – React Native, Expo, Expo, and native Android APIs for usage tracking, app blocking, and screen recording
- **Backend** – Node.js, Express, MongoDB, and Mongoose
- **APIs and services** – Azure OpenAI for proof review and the in-app assistant, Google Sign-In, Expo Push Service with Firebase Cloud Messaging, and OpenStreetMap tiles via Leaflet
- **Media processing** – FFmpeg for sampling video frames for AI review
