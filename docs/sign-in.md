# Switching on accounts

The app already has the screens and code for email and Google sign-in. It only needs a (free) Firebase project to talk to.

1. Open console.firebase.google.com, create a project, and leave analytics off.
2. Authentication, Sign-in method: switch on **Email/Password** and **Google**.
3. Firestore Database: create it, then paste the contents of `firestore.rules` under Rules. This keeps every person's progress private to them.
4. Project settings, Your apps, Web: register an app and copy the `firebaseConfig = { ... }` block.
5. On GitHub: Settings, Secrets and variables, Actions, Variables. Add `VITE_FIREBASE_CONFIG` and paste the block as the value.

For Google sign-in inside the Android app, two more things:

6. Project settings, Your apps, Android: package name `com.strengthful.app`, SHA-1 `5F:91:0A:A4:53:F9:1F:39:3D:91:BB:33:EE:4E:07:64:77:F4:BF:5C`.
7. Authentication, Sign-in method, Google, Web SDK configuration: copy the **Web client ID** into a second variable called `VITE_GOOGLE_WEB_CLIENT_ID`.

Then run the build again (Actions, build, Run workflow). The values above are identifiers, not passwords, so they may be public.
