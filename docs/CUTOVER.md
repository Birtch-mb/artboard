# Production cutover: baselined migrations + root-context builds

One-time runbook for moving production from hand-applied schema changes and
per-app build roots to `prisma migrate deploy` and repo-root builds driven by
`apps/*/railway.json`. Applies to the commits on `dev` after `5ebca8e`.

## What changes

| | Before | After |
|---|---|---|
| Schema changes | Applied by hand; `_prisma_migrations` empty | `prisma migrate deploy` in Backend `preDeployCommand` |
| Migrations | 7 committed + 5 untracked, did not match prod | `20261205000000_baseline` (generated from prod) + `20261205000100_scene_department_notes` |
| Prisma schema | Two copies (`apps/api/prisma`, `packages/db/prisma`) | `packages/db/prisma/schema.prisma` only |
| Railway root dir | `/apps/api`, `/apps/web` | `/` (lockfile + workspace visible, frozen install) |
| Railway config | `railway.json` never applied (no config path set) | `/apps/api/railway.json`, `/apps/web/railway.json` |

## Already done (2026-12-05)

- Railway volume backup of Postgres: "Pre-Phase-0 baseline 2026-12-05"
  (`65fbb7bb-5dbd-40a4-a2ae-b46bf7cb0bfa`).
- Logical dump: `~/development/ARTBOARD/backups/artboard-prod-2026-12-05.dump`
  (custom format, restored locally and verified: 1,986 scenes).
- Rehearsed against a restored prod copy: `resolve` then `deploy` gives 0 drift and data intact.
  Also rehearsed: deploy to an empty DB, shadow replay, and the skipped-`resolve` failure plus recovery.
- Clean-checkout build: `pnpm install --frozen-lockfile` and both build and start commands pass.

## Steps

Do these in order. Do them when nobody is editing.

### 1. Fresh backup

Railway → Postgres → Backups → **Create backup**. Note the backup id.

### 2. Mark the baseline as applied in prod

Prod has no public DB endpoint, so open a temporary one:

1. Railway → Postgres → Settings → Networking → **TCP Proxy** → enable on port 5432.
2. Copy `DATABASE_PUBLIC_URL` from the Postgres service variables.
3. Run from a checkout of `dev`:

   ```bash
   cd packages/db
   DATABASE_URL='<DATABASE_PUBLIC_URL>' npx prisma migrate resolve --applied 20261205000000_baseline
   DATABASE_URL='<DATABASE_PUBLIC_URL>' npx prisma migrate status
   ```

   Expected result: the first command records the baseline. `status` lists exactly one pending migration, `20261205000100_scene_department_notes`.
4. **Remove the TCP proxy.**

This only inserts one row into `_prisma_migrations`. The running app is unaffected.

### 3. Point the Railway services at the new config

**Backend** service → Settings:
- Root Directory: `/`
- Config-as-code → Railway Config File: `/apps/api/railway.json`

**Frontend** service → Settings:
- Root Directory: `/`
- Railway Config File: `/apps/web/railway.json`

Changing these may start a deploy of the current `main`. That deploy can fail. A failed build or pre-deploy step doesn't replace the active deployment, so prod stays up.

### 4. Merge and deploy

```bash
git checkout main && git merge --ff-only dev && git push origin main
```

Watch the Backend deploy logs. The pre-deploy step should apply
`20261205000100_scene_department_notes` and print "All migrations have been successfully applied".

### 5. Verify

- [ ] Backend deploy is Active. `GET https://<backend>/api/v1/productions` returns 401.
- [ ] Frontend deploy is Active. Sign in, open a production, and check that the scene list loads.
- [ ] The department tabs on a scene save and reload (this uses the new `SceneDepartmentNote` table).
- [ ] `prisma migrate status` against prod says "Database schema is up to date" (needs the TCP proxy again; remove it afterwards).
- [ ] The Backend logs show no `ExceptionFilter` errors during the checks.

From now on, every schema change ships as a migration in `packages/db/prisma/migrations`. Never apply schema changes by hand.

## Recovery

| Symptom | Fix |
|---|---|
| Pre-deploy fails with **P3018** "type … already exists" | Step 2 was skipped. The deploy recorded a failed baseline row. Run step 2's `resolve` command (it clears the failure), then redeploy. Data is untouched. Rehearsed. |
| Build fails after step 3 | The previous deployment keeps serving. Fix and push again, or revert the step 3 settings (root `/apps/api` and `/apps/web`, clear the config file path) and redeploy the previous deployment. |
| The new code misbehaves | Railway → Deployments → **Redeploy** the previous active deployment, after reverting the step 3 settings. The extra `_prisma_migrations` rows and the `SceneDepartmentNote` table are harmless to the old code. |
| Data loss or corruption | Restore the step 1 volume backup (Railway → Postgres → Backups → Restore). Or `pg_restore --clean --no-owner` the logical dump into the database. |
