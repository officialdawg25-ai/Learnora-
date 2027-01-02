# LEIE: deployment

Each step is safe to stop after. Until step 2 the app behaves as before, and the Source Intelligence Centre says it is not switched on.

1. **Test.** CI must be green on the commit.
2. **Database.** Apply, in order, `20261231230000_science_institutions.sql` (earlier work, still waiting), `20270101040000_leie_foundation.sql` and `20270101040100_leie_review_and_retrieval.sql`. They add; they do not delete. Try them on a Supabase branch first and take a backup.
3. **R2.** The bucket `learnora-official-sources` was created on 2 January 2027. Keep it private.
4. **Worker.** From `services/leie`: `npm ci`, `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`, `npx wrangler secret put LEIE_RUNNER_TOKEN`, `npx wrangler deploy`. Later deployments come from CI once `LEIE_CLOUDFLARE_API_TOKEN` is set.
5. **Check.** `/health` on the Worker must answer 200 with all three values true. Within ten minutes the Overview must show the monitor as running.
6. **Runner.** Set `LEIE_WORKER_URL` and `LEIE_RUNNER_TOKEN` in GitHub and start "Official sources runner" once by hand. On Cloudflare's free plan a Worker has very little processor time for each request, so reading large PDFs may fail there. If jobs stop with a time limit, set `PROCESS_IN_WORKER` to `false` and `LEIE_PROCESS_ON_RUNNER` to `true`.
7. **Permissions.** Give the right administrators `sources:view`, `sources:manage` and `sources:verify`. Platform owners already have them.
8. **Website.** Set `VITE_SOURCE_MONITOR_URL` and rebuild.
9. **Sources.** Record each source's terms, then switch on one connector at a time.

## Going back
Switch the connectors off, or remove the Worker's schedule. Published documents stay. The new tables can stay unused. Do not drop them: they hold the record of decisions.
