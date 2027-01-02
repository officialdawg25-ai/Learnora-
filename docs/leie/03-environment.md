# LEIE: settings

Never put a secret in the repository or in a `VITE_` variable.

| Name | Where | Secret | Purpose |
|---|---|---|---|
| `LEIE_SUPABASE_SERVICE_KEY` | GitHub Actions secret | Yes | The Supabase service key. The deploy job gives it to the Worker as `SUPABASE_SERVICE_ROLE_KEY`, which lets the monitor use the queue. You can set that Worker secret directly on Cloudflare instead |
| `LEIE_RUNNER_TOKEN` | GitHub Actions secret | Yes | The runner's door. The deploy job gives the same value to the Worker. Make one with `openssl rand -hex 32` |
| `LEIE_CLOUDFLARE_API_TOKEN` | GitHub Actions secret | Yes | Deploys the Worker. Make it from Cloudflare's "Edit Cloudflare Workers" template, for this account only, and add Workers AI edit rights |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions variable | No | The account to deploy to |
| `LEIE_WORKER_URL` | GitHub Actions variable, optional | No | The monitor's address, if it is not the expected one |
| `LEIE_PROCESS_ON_RUNNER` | GitHub Actions variable | No | `true` moves file reading to the runner (see deployment, step 6) |
| `VITE_SOURCE_MONITOR_URL` | Website build variable | No | The monitor's address, so administrators can download stored originals |
| `APP_ORIGINS`, `USER_AGENT`, `EMBEDDING_MODEL`, `PROCESS_IN_WORKER`, `JOBS_PER_TICK` | `services/leie/wrangler.jsonc` | No | Worker settings |
| `CLOUDFLARE_AI_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Supabase function secrets | First one | Already used by `learnora-ai`; also used for meaning search |
