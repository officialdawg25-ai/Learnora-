import type { CapacitorConfig } from '@capacitor/cli'

// Android app wrapper around the Vite build in dist/. The web files are
// bundled inside the APK; only Supabase, LiveKit and PayFast traffic goes
// over the network.
const config: CapacitorConfig = {
  appId: 'za.co.learnora.app',
  appName: 'Learnora',
  webDir: 'dist',
  android: { allowMixedContent: false, captureInput: true, webContentsDebuggingEnabled: false },
  server: { androidScheme: 'https' },
}
export default config
