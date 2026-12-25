# Strengthful

From clay to gold: a strength app that builds a plan around your level, your day and the time you have.

What you can do decides what you are given. Nothing depends on how old you are: sign-up has one tick ("I'm 13 or older, or a parent is with me") and no age is asked or stored.

- **Plans that adapt.** A small on-device model learns how strong you are and re-plans after every set.
- **Camera coach.** Pose detection counts reps and checks form on the phone. No video leaves the device.
- **Movement that counts itself.** Walks, hikes, jogs, runs and rides are recognised from how your leg moves, so a car ride counts for nothing.
- **Habit design.** The research behind it, and what the app refuses to do, is in `docs/`.

## Walking, running and riding

There is no Start button. Keep the phone in a **trouser pocket**: that is the only place it is made for. In a bag, a jacket or your hand, movement may be missed or turned down.

| Noticed | How it is told apart |
| --- | --- |
| Walk, jog, run | the beat of your steps and how hard you land |
| Ride | your leg going round smoothly |
| Hike | walking while climbing steadily for a few minutes (about 4 metres a minute or more) |

Cars, buses, trains, motorbikes, a shaken phone and a fidgeting leg are not counted.

- An outing needs a minute of movement. It ends after two minutes without any, or when you change between walking, running and riding and stay changed for about a minute.
- Hikes need a phone with an air pressure sensor; without one they count as walks. Only height gained on your own legs is looked at, so a lift or a drive up a hill adds nothing, and a few flights of stairs stay a walk.
- The installed Android app also counts with the screen off and shows one quiet notification while it is on. In a browser it counts only while the page is open, and cannot tell hikes.
- Distance is a rough guess from your steps and height. Rides show none.
- The raw sensor readings stay on the phone and are thrown away once counted. Switching tracking off deletes them. What is kept is the outing: when, how long, steps, distance, climb.
- The rules were tuned on simulated sensor readings, not yet on many real phones and people, so expect mistakes.

## What each Android permission is for

| Permission | Why |
| --- | --- |
| Camera | counting reps and checking form and posture, on the phone |
| Notifications | the tracking notice, training reminders and sitting breaks; saying no still counts your movement |
| Foreground service, health foreground service | noticing walks and rides with the screen off |
| Wake lock | keeping the processor awake while you are moving with the screen off |
| Run at startup | starting tracking and reminders again after a restart |
| High sampling rate sensors | Android wants a health service to hold a sensor permission; this one asks you nothing |
| Exact alarms | declared by the reminder library; the app never asks you to switch it on |
| Vibrate | the small buzz you feel as you tap and train |
| Internet, use credentials | signing in and keeping a copy of your progress in your own account |
| Biometrics, fingerprint | declared by the sign-in libraries; the app never asks for your fingerprint |

There is no location, microphone or physical activity permission. The motion and air pressure sensors need none.

## Running it

`npm install --legacy-peer-deps`, `npm run wasm`, `npm run dev` starts it on a computer. `npm run phone` serves it over https for a phone on the same wifi.
Every push builds an APK under Actions, build, Artifacts. To switch on accounts, follow `docs/sign-in.md`.
