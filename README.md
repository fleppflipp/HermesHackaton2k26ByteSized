# Prezent

Prezent is an Android app for digital wellbeing that helps you focus on the tasks you set for yourself. Completing those tasks earns screen time, and using the apps you choose to limit spends it. You can set your own rules in solo mode or create a group with friends.

- **Prove what you completed.** Submit a screenshot, video, screen recording, or step count. AI reviews screenshots and recordings, step counts are checked against the task's target, and groups can require a set number of member approvals before awarding time.
- **Decide when apps can interrupt.** Choose how much time each task earns and whether to block selected apps or simply log their use when a task is still pending or your balance runs out.
- **Set rules for places and time together.** A group can block or log app use at places like campus or work for selected members. It can also block distracting apps when enough members are together.
- **See how the group is doing.** Shared statistics show screen time by app, logged usage, and how many tasks each member completed.

## Technologies

- **Language** – TypeScript
- **Android app** – React Native, Expo, Expo, and native Android APIs for usage tracking, app blocking, and screen recording
- **Backend** – Node.js, Express, MongoDB, and Mongoose
- **APIs and services** – Azure OpenAI for proof review and the in-app assistant, Google Sign-In, Expo Push Service with Firebase Cloud Messaging, and OpenStreetMap tiles via Leaflet
- **Media processing** – FFmpeg for sampling video frames for AI review
