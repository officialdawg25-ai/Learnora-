# LEIE: settings

Never put a secret in the repository or in a `VITE_` variable.

| Name | Where | Secret | Purpose |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret | Yes | Lets the monitor use the queue |
| `LEIE_RUNNER_TOKEN` | Worker secret and GitHub Actions secret, same value | Yes | The runner's door. Make one with `openssl rand -hex 32` |
| `LEIE_CLOUDFLARE_API_TOKEN` | GitHub Actions secret | Yes | Deploys the Worker. Needs Workers Scripts, Workers R2 Storage and Workers AI edit rights |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions variable | No | The account to deploy to |
| `LEIE_WORKER_URL` | GitHub Actions variable | No | The monitor's address |
| `LEIE_PROCESS_ON_RUNNER` | GitHub Actions variable | No | `true` moves file reading to the runner (see deployment, step 6) |
| `VITE_SOURCE_MONITOR_URL` | Website build variable | No | The monitor's address, so administrators can download stored originals |
| `APP_ORIGINS`, `USER_AGENT`, `EMBEDDING_MODEL`, `PROCESS_IN_WORKER`, `JOBS_PER_TICK` | `services/leie/wrangler.jsonc` | No | Worker settings |
| `CLOUDFLARE_AI_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Supabase function secrets | First one | Already used by `learnora-ai`; also used for meaning search |
