import type { CapacitorConfig } from '@capacitor/cli'

// Android app wrapper around the Vite build in dist/. The web files are
// bundled inside the APK; only Supabase, LiveKit and PayFast traffic goes
// over the network. The app has no background services, boot receivers,
// notifications or wake locks: when it is closed it does nothing.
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
  server: { androidScheme: 'https' },
}
export default config
