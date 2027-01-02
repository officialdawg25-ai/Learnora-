# Learnora for Android

The Android app is a Capacitor wrapper around the web build. The web files ship inside the APK. Only Supabase, LiveKit and PayFast traffic goes over the network.

## What the app does on a phone

- **Permissions:** internet and network state. Camera and microphone are requested only when someone turns them on in a live class, and are released when they leave.
- **No background work:** no services, boot receivers, notifications, alarms or wake locks. When the app is closed it does nothing. CI fails the build if any of these appear (see "Check the APK" in `.github/workflows/ci.yml`).
- **Backups:** signed-in sessions are excluded from cloud backup and device transfer (`data_extraction_rules.xml`).
- **3D lab:** draws only while something changes, at no more than 1.5× resolution on phones (1× on low-memory phones), and lowers its resolution further if frames are slow.

## Fixes from the December 2026 review

The owner reported that their phone misbehaved after installing the app. There is no direct evidence of the cause, because no device logs exist. The review found these problems and fixed them:

| Problem | Effect on a phone | Fix |
|---|---|---|
| `captureInput: true` | A simplified keyboard connection: swipe typing, autocorrect and some keyboards can misbehave inside the app | Removed (normal keyboard) |
| Debug APK | Debuggable builds run less optimised and use more CPU and battery | Release build, `debuggable false`, checked in CI |
| New signing key and `versionCode 1` on every build | A new build cannot install over the old one ("App not installed") | `versionCode` increases with each CI run; a permanent key (below) |
| Edge-to-edge not handled (Android 15) | The top bar and bottom controls sit under the status and gesture bars | `adjustMarginsForEdgeToEdge: 'auto'` |
| Old system WebView | The app could load half-broken | `minWebViewVersion: 87`: Capacitor asks the user to update Android System WebView instead |
| 3D lab drew 60 frames a second, even when idle, at up to 2× resolution with the high-performance GPU preference | Heat and battery drain while the lab is open | Draws only on change; lower resolution caps; default GPU preference |
| Learner navigation missing offline | Offline screens unreachable | The last confirmed roles are kept on the device for navigation only and cleared on sign-out |

## Download

Every release to `main` publishes the newest build as the pre-release `android-preview`:

https://github.com/officialdawg25-ai/Learnora-/releases/download/android-preview/learnora.apk

Its SHA-256 checksum is published alongside it as `learnora.apk.sha256`.

## Permanent signing key

The key was made on 2 January 2027. The owner holds it. Its public fingerprint is in `android/signing-certificate.sha256`.

**One-time step.** In GitHub, open **Settings → Secrets and variables → Actions** and add two secrets:
- `ANDROID_KEYSTORE_BASE64`: the whole content of `ANDROID_KEYSTORE_BASE64.txt`
- `ANDROID_KEYSTORE_PASSWORD`: the content of `ANDROID_KEYSTORE_PASSWORD.txt`

The next release to main is then signed with it. Anyone with an older build uninstalls it one last time. After that, every new APK installs over the old one, and people stay signed in.

**Keep a safe copy** of `learnora-release.jks` and its password, for example in a password manager. GitHub never shows a secret again. If the key is lost, everyone must uninstall once more.

What the build guarantees:
- A damaged key, a wrong password or a different key stops the build (`scripts/android/signing-key.sh`).
- Once an APK with the permanent key is published, one without it is never published over it, and the version number must go up (`scripts/android/installs-over.sh`).
- Without the two secrets, builds use a one-off key as before, and the release notes say so.

Never commit the key: this repository is public.
