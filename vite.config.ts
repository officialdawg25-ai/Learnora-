import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Lists the build files for the screens that work offline, so the service
// worker can save them on install (public/sw.js). Heavy, online-only screens
// such as the live classroom are left out to keep the first download small.
const OFFLINE_SCREENS = ['MemoryForgeWorkspace', 'LearningPlayer', 'LearnerPortal', 'LearnerUtilityWorkspace', 'StartingPointWorkspace']
const SCIENCE_SCREENS = ['ScienceLabsHome', 'PhysicsLabWorkspace', 'ChemLabWorkspace']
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
      // Everything the laboratories may open, for "Save the laboratory on this device" (src/science/school/offlineLab.ts).
      const lab = new Set<string>()
      const reach = (name: string) => {
        const c = bundle[name]
        if (!c || lab.has(name) || files.has(name)) return
        lab.add(name)
        if (c.type !== 'chunk') return
        c.imports.forEach(reach); c.dynamicImports.forEach(reach)
        const meta = (c as unknown as { viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> } }).viteMetadata
        meta?.importedCss?.forEach(f => lab.add(f)); meta?.importedAssets?.forEach(f => lab.add(f))
      }
      for (const [name, c] of Object.entries(bundle)) if (c.type === 'chunk' && SCIENCE_SCREENS.includes(c.name)) reach(name)
      const size = (f: string) => { const c = bundle[f]; return !c ? 0 : c.type === 'chunk' ? Buffer.byteLength(c.code) : Buffer.byteLength(c.source) }
      this.emitFile({ type: 'asset', fileName: 'science-manifest.json', source: JSON.stringify({ files: [...lab].map(f => '/' + f).sort(), bytes: [...lab].reduce((n, f) => n + size(f), 0) }) })
    },
  }
}

// Every build writes /version.json; an open app compares it with the build it runs and reloads onto a
// newer deploy (src/lib/appUpdate.ts). That is how the Android app, which shows the live site, stays current.
const BUILD_ID = process.env.GITHUB_SHA || process.env.WORKERS_CI_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || `local-${Date.now()}`
function versionFile(): Plugin {
  return {
    name: 'learnora-version-file',
    apply: 'build',
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) }) },
  }
}

export default defineConfig({
  plugins: [react(), offlineManifest(), versionFile()],
  define: { __LEARNORA_BUILD__: JSON.stringify(BUILD_ID) },
  // three.js is shared by the ChemLab and PhysicsLab rooms: one named chunk, downloaded once and only
  // when a 3D laboratory opens.
  // The stage's loaders and decoders (glTF, meshopt) stay with the scenes that load models.
  build: { rollupOptions: { output: { experimentalMinChunkSize: 1000, manualChunks: (id) => (id.includes('/node_modules/three/') && !/examples\/jsm\/(loaders|libs|geometries)\//.test(id) ? 'three3d'
    // What every laboratory scene shares (room, materials, hands, instruments) is one download, kept for the next lab.
    : /\/src\/science\/stage\/(?!Stage|rig|glb)[\w/]+\.ts$/.test(id) ? 'stage'
    // The practicals themselves, apart from the screens that show them, in pieces by subject.
    : /\/src\/physicslab\/(learning|engine)\/(motion|flight|projectile|vertical|firstlaw|thirdlaw|collision|doppler|newton|friction|momentum|energy|power|hooke)\.ts$/.test(id) ? 'practicals-mechanics'
    : /\/src\/physicslab\/(learning|engine)\/(circuit|schematic|ohm|networks|board|boardmap|boardlab|scope|scopelab|hand)\.ts$/.test(id) ? 'practicals-electricity'
    : /\/src\/physicslab\/practicals\/\w+\.ts$/.test(id) ? 'practicals-science'
    : id.includes('/src/science/quality') ? 'quality' : undefined) } } }, // on its own: pages outside the 3D labs read it too
})
