import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Lists the build files for the screens that work offline, so the service
// worker can save them on install (public/sw.js). Heavy, online-only screens
// such as the live classroom are left out to keep the first download small.
const OFFLINE_SCREENS = ['MemoryForgeWorkspace', 'LearningPlayer', 'LearnerPortal', 'LearnerUtilityWorkspace', 'StartingPointWorkspace']
function offlineManifest(): Plugin {
  return {
    name: 'learnora-offline-manifest',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = new Set<string>()
      const add = (name: string) => {
        const c = bundle[name]
        if (!c || files.has(name)) return
        files.add(name)
        if (c.type === 'chunk') {
          c.imports.forEach(add)
          const css = (c as unknown as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata?.importedCss
          css?.forEach(f => files.add(f))
        }
      }
      for (const [name, c] of Object.entries(bundle)) {
        if (c.type === 'chunk' && (c.isEntry || OFFLINE_SCREENS.includes(c.name))) add(name)
      }
      this.emitFile({ type: 'asset', fileName: 'offline-manifest.json', source: JSON.stringify({ files: [...files].map(f => '/' + f).sort() }) })
    },
  }
}

export default defineConfig({ plugins: [react(), offlineManifest()] })
