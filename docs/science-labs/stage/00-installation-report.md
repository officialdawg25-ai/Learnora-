# Installation report (Phase 0)

Checked 27 December 2026 in the cloud development container. Statuses: **VERIFIED** (installed and seen working),
**PARTIAL** (installed, some use not confirmed), **BLOCKED**, **NOT INSTALLED** (by decision, with the reason).

| Item | What was done | How it was checked | Status |
|---|---|---|---|
| three.js skills (17) | `npx skills add cesartevisual/threejs-skills` (MIT) into `.claude/skills/threejs-*`; locked in `skills-lock.json` | Files present with valid `SKILL.md` frontmatter; listed by a headless `claude -p` run | VERIFIED |
| threejs-r3f skill | Skipped | The labs use imperative three.js, not React Three Fiber (see 01-audit) | NOT INSTALLED (not applicable) |
| Design plugins (7): threejs-webgl, react-three-fiber, gsap-scrolltrigger, blender-web-pipeline, substance-3d-texturing, web3d-integration-patterns, modern-web-design | `claude plugin marketplace add freshtechbro/claudedesignskills`, then `claude plugin install <name>@claude-design-skillstack -s project`; recorded in `.claude/settings.json` | `claude plugin list` shows all seven at project scope, enabled. Security review: MIT licence; none of the seven declares hooks or MCP servers; their helper scripts make no network or subprocess calls | VERIFIED |
| Other plugins in that marketplace (barba-js, react-spring-physics, …) | Not installed | Two declare hooks/MCP servers; none was needed | NOT INSTALLED (by decision) |
| Project skills (10): chemlab-audit, chemlab-art-direction, chemlab-environment-engineering, chemlab-3d-asset-engineering, chemlab-materials-and-lighting, chemlab-interaction-engineering, chemlab-ux-engineering, chemlab-motion-engineering, chemlab-visual-quality-assurance, chemlab-mobile-performance | Written in `.claude/skills/<name>/SKILL.md`, grounded in the code in `src/science/stage` | A headless `claude -p` run listed all ten; each is invoked as `/<name>` (skills are slash commands in Claude Code, so no separate command files were added) | VERIFIED |
| Playwright MCP | `claude mcp add playwright -s local -- npx -y @playwright/mcp@latest --headless --isolated --no-sandbox --executable-path /opt/pw-browsers/chromium` (local scope, not committed) | `claude mcp list` shows it connected; a stdio session returned 25 tools and `browser_navigate` loaded a page | VERIFIED (this container only) |
| Playwright (library) | Pre-installed Chromium and Playwright | All screenshots and e2e tests in 05-verification | VERIFIED |
| Blender | `apt-get install blender python3-numpy` → Blender 4.0.2 | Built `src/science/stage/models/dynamics-car.glb` from `scripts/stage/dynamics_car.py`; Cycles test render | VERIFIED (Cycles without denoising: this build has no OIDN) |
| glTF-Transform | `npx -y @gltf-transform/cli@4` in `scripts/stage/build-assets.sh` | `gltf-transform validate` passes on the GLB | VERIFIED |
| Draco | Not used | Not in the apt Blender build; meshopt is used instead | NOT INSTALLED |
| Adobe Substance 3D | Not available | Commercial desktop software; only the guidance skill is installed. Textures are procedural (`textures.ts`) | NOT INSTALLED |
| React Three Fiber, drei, GSAP (npm) | Not added to the app | No capability gained over the existing imperative three.js; extra bundle weight (see 01-audit) | NOT INSTALLED (by decision) |

Plugin and skill availability in **new** sessions depends on the machine: project-scope plugins are fetched from GitHub
when a session starts with `.claude/settings.json` present. The Playwright MCP entry is local to this container.
