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
| New signing key and `versionCode 1` on every build | A new build cannot install over the old one ("App not installed") | `versionCode` increases with each CI run; a stable key can be supplied (below) |
| Edge-to-edge not handled (Android 15) | The top bar and bottom controls sit under the status and gesture bars | `adjustMarginsForEdgeToEdge: 'auto'` |
| Old system WebView | The app could load half-broken | `minWebViewVersion: 87`: Capacitor asks the user to update Android System WebView instead |
| 3D lab drew 60 frames a second, even when idle, at up to 2× resolution with the high-performance GPU preference | Heat and battery drain while the lab is open | Draws only on change; lower resolution caps; default GPU preference |
| Learner navigation missing offline | Offline screens unreachable | The last confirmed roles are kept on the device for navigation only and cleared on sign-out |

## Download

Every push to a branch publishes the newest build as the pre-release `android-preview`:

https://github.com/officialdawg25-ai/Learnora-/releases/download/android-preview/learnora.apk

Its SHA-256 checksum is published alongside it as `learnora.apk.sha256`.

## Stable signing (one-time owner step)

Until a stable key is added, each build is signed with its own one-off key. Before installing a newer build, uninstall the older one. To make updates install over each other:

1. On a computer with Java installed, create a key and keep the file and passwords somewhere safe. Losing them means users must reinstall.
   `keytool -genkeypair -keystore learnora-release.jks -alias learnora -keyalg RSA -keysize 2048 -validity 10000`
2. In GitHub, open the repository, then **Settings → Secrets and variables → Actions**, and add:
   - `ANDROID_KEYSTORE_BASE64`: the output of `base64 -w0 learnora-release.jks`
   - `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`learnora`) and `ANDROID_KEY_PASSWORD`
3. Push any commit. The release notes then say "Installs over earlier builds signed with the same key."

Never commit the keystore: this repository is public.
