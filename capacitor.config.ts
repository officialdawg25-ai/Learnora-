import type { CapacitorConfig } from '@capacitor/cli'

// The Android app shows the live Learnora website (same build, same accounts), so every push to main
// that Cloudflare deploys reaches installed apps the next time they open, and an app left open reloads
// onto it at a safe moment (src/lib/appUpdate.ts): no reinstall for app updates. Only a change to the
// native shell (this file, android/, Capacitor plugins) needs a new APK.
// dist/ is still bundled: offline.html is shown when the site cannot be reached and nothing is cached yet.
// The app has no background services, boot receivers, notifications or wake locks: closed, it does nothing.
const APP_URL = (process.env.LEARNORA_APP_URL ?? 'https://learnora.officialdawg25.workers.dev').replace(/\/$/, '')
const config: CapacitorConfig = {
  appId: 'za.co.learnora.app',
  appName: 'Learnora',
  webDir: 'dist',
  loggingBehavior: 'none',
  android: {
    allowMixedContent: false,
    // The normal Android keyboard connection: the simplified one ('captureInput')
    // breaks swipe typing, autocorrect and some keyboards.
    captureInput: false,
    webContentsDebuggingEnabled: false,
    // Android 15 draws apps edge to edge; keep Learnora clear of the status and
    // navigation bars so no control sits underneath them.
    adjustMarginsForEdgeToEdge: 'auto',
    // The build targets Chrome 87+. Older system WebViews get Capacitor's
    // "update Android System WebView" screen instead of a broken app.
    minWebViewVersion: 87,
  },
  server: { url: APP_URL, errorPath: 'offline.html', androidScheme: 'https' },
}
export default config
