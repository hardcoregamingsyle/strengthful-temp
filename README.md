# Strengthful

From clay to gold: a strength app that builds a plan around your level, your day and the time you have.

- **Plans that adapt.** A small on-device model learns how strong you are in five patterns and re-plans after every set.
- **Camera coach.** Pose detection counts reps and checks form on the phone. No video leaves the device.
- **Honest movement tracking.** Walks, runs, rides and hikes are recognised from the rhythm of your body, so a car ride counts for nothing.
- **Habit design.** The research behind it, and what the app refuses to do, is in `docs/`.

`npm install --legacy-peer-deps`, `npm run wasm`, `npm run dev` starts it on a computer. `npm run phone` serves it over https for a phone on the same wifi.
Every push builds an APK under Actions, build, Artifacts. To switch on accounts, follow `docs/sign-in.md`.
