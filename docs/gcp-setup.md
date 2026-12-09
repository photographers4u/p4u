# GCP setup: storage, media worker, scheduled jobs

One-time setup for Milestone B, run on 2026-12-06 in project
`photographers4u` (account work.photographers4u@gmail.com, Mumbai region).
Steps 1, 4 and 5 are done; the app key in step 2 is still to do. Kept here so
the setup can be repeated or audited.

| What | Name |
| --- | --- |
| Buckets | `p4u-media-public` (public read), `p4u-media-private` |
| Service accounts | `p4u-app` (the app), `p4u-media` (worker), `p4u-eventarc` |
| Media worker | Cloud Run `p4u-media`, https://p4u-media-947929980812.asia-south1.run.app |
| Upload trigger | Eventarc `p4u-media-finalized` |
| Scheduled jobs | `p4u-followup-digest`, `p4u-lead-nudges`, `p4u-invoice-reminders`, `p4u-review-requests`, `p4u-rank-scores`, `p4u-billing-reconcile` (paused until the app is deployed) |

```bash
PROJECT=photographers4u
REGION=asia-south1
APP=https://photographers4u.com
gcloud config set project $PROJECT
gcloud services enable storage.googleapis.com run.googleapis.com \
  eventarc.googleapis.com cloudscheduler.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com
```

## 1. Buckets

```bash
# Public: avatars, portfolio, covers, quote documents.
gcloud storage buckets create gs://p4u-media-public --location=$REGION \
  --uniform-bucket-level-access
gcloud storage buckets add-iam-policy-binding gs://p4u-media-public \
  --member=allUsers --role=roles/storage.objectViewer

# Private: Contact Sheet originals, previews, edits, zips.
gcloud storage buckets create gs://p4u-media-private --location=$REGION \
  --uniform-bucket-level-access --public-access-prevention
```

Browsers upload large files straight into the private bucket, so it needs CORS:

```bash
cat > cors.json <<EOF
[{"origin": ["$APP"], "method": ["PUT", "POST", "GET"],
  "responseHeader": ["Content-Type", "Content-Range", "Range", "x-goog-resumable"],
  "maxAgeSeconds": 3600}]
EOF
gcloud storage buckets update gs://p4u-media-private --cors-file=cors.json
```

Lifecycle rules handle storage cost, so the app needs no cleanup code. Zips
are deleted after 3 days. Originals move to cheaper storage as they age:

```bash
cat > lifecycle.json <<'EOF'
{"rule": [
  {"action": {"type": "Delete"},
   "condition": {"age": 3, "matchesSuffix": [".zip"]}},
  {"action": {"type": "SetStorageClass", "storageClass": "NEARLINE"},
   "condition": {"age": 30, "matchesPrefix": ["sheets/"]}},
  {"action": {"type": "SetStorageClass", "storageClass": "COLDLINE"},
   "condition": {"age": 90, "matchesPrefix": ["sheets/"]}}
]}
EOF
gcloud storage buckets update gs://p4u-media-private --lifecycle-file=lifecycle.json
```

**Optional CDN.** Put a global external HTTPS load balancer with Cloud CDN in
front of `p4u-media-public`, e.g. on `media.photographers4u.com`. Until then, use
`https://storage.googleapis.com/p4u-media-public` as the media base URL.

## 2. Service account for the app (Hostinger)

```bash
gcloud iam service-accounts create p4u-app
SA=p4u-app@$PROJECT.iam.gserviceaccount.com
for B in p4u-media-public p4u-media-private; do
  gcloud storage buckets add-iam-policy-binding gs://$B \
    --member=serviceAccount:$SA --role=roles/storage.objectAdmin
done
# Lets the app sign upload/download URLs with its own key.
gcloud iam service-accounts keys create key.json --iam-account=$SA
base64 -i key.json | tr -d '\n'   # -> GCP_SA_KEY_B64
```

The organization enforces `iam.disableServiceAccountKeyCreation` (Google's
default for new orgs), so the key command fails until an org admin allows
keys for this project. Hostinger runs outside Google Cloud and can't use
keyless sign-in, so a key is needed. Allow it for this project only, create
the key, then turn the policy back on (the key keeps working):

```bash
gcloud organizations add-iam-policy-binding 308963665226 \
  --member=user:work.photographers4u@gmail.com --role=roles/orgpolicy.policyAdmin
cat > keys-off.yaml <<'EOF'
name: projects/photographers4u/policies/iam.disableServiceAccountKeyCreation
spec:
  rules:
  - enforce: false
EOF
gcloud org-policies set-policy keys-off.yaml
# ...create the key as above...
gcloud org-policies delete iam.disableServiceAccountKeyCreation --project=photographers4u
```

Then add these app env vars on Hostinger and redeploy:

```
STORAGE_PROVIDER=gcs
GCP_PROJECT_ID=<PROJECT>
GCP_SA_KEY_B64=<output above>
GCS_PUBLIC_BUCKET=p4u-media-public
GCS_PRIVATE_BUCKET=p4u-media-private
NEXT_PUBLIC_MEDIA_BASE_URL=https://storage.googleapis.com/p4u-media-public
CRON_SECRET=<openssl rand -hex 32>
MEDIA_WORKER_SECRET=<openssl rand -hex 32>
```

Delete `key.json` from disk afterwards.

## 3. Move existing ImageKit files

```bash
pnpm media:migrate                    # dry run: counts only
pnpm media:migrate --apply --limit 20 # small batch; spot-check a few profiles
pnpm media:migrate --apply            # the rest (~9,700 files); re-run to retry failures
```

Keep ImageKit for a week after the run. Cancel it once nothing has loaded
from `ik.imagekit.io` in that time.

## 4. Media worker (Cloud Run)

```bash
cd workers/media
gcloud iam service-accounts create p4u-media
MEDIA_SA=p4u-media@$PROJECT.iam.gserviceaccount.com
gcloud storage buckets add-iam-policy-binding gs://p4u-media-private \
  --member=serviceAccount:$MEDIA_SA --role=roles/storage.objectAdmin

gcloud run deploy p4u-media --source . --region=$REGION \
  --service-account=$MEDIA_SA --no-allow-unauthenticated \
  --memory=2Gi --cpu=2 --timeout=3600 --concurrency=4 \
  --set-env-vars=APP_CALLBACK_URL=$APP/api/internal/media/processed,GCS_PRIVATE_BUCKET=p4u-media-private,MEDIA_WORKER_SECRET=<same as app>

# The app (Hostinger) calls /zip with its service account.
gcloud run services add-iam-policy-binding p4u-media --region=$REGION \
  --member=serviceAccount:p4u-app@$PROJECT.iam.gserviceaccount.com \
  --role=roles/run.invoker
```

Eventarc runs the worker for every finished upload in the private bucket:

```bash
gcloud iam service-accounts create p4u-eventarc
EV_SA=p4u-eventarc@$PROJECT.iam.gserviceaccount.com
gcloud run services add-iam-policy-binding p4u-media --region=$REGION \
  --member=serviceAccount:$EV_SA --role=roles/run.invoker
gcloud projects add-iam-policy-binding $PROJECT \
  --member=serviceAccount:$EV_SA --role=roles/eventarc.eventReceiver
# GCS must be allowed to publish events.
GCS_AGENT=$(gcloud storage service-agent --project=$PROJECT)
gcloud projects add-iam-policy-binding $PROJECT \
  --member=serviceAccount:$GCS_AGENT --role=roles/pubsub.publisher
# On a new project the Eventarc service agent may not exist yet.
gcloud beta services identity create --service=eventarc.googleapis.com
PN=$(gcloud projects describe $PROJECT --format="value(projectNumber)")
gcloud projects add-iam-policy-binding $PROJECT \
  --member=serviceAccount:service-$PN@gcp-sa-eventarc.iam.gserviceaccount.com \
  --role=roles/eventarc.serviceAgent

gcloud eventarc triggers create p4u-media-finalized --location=$REGION \
  --destination-run-service=p4u-media --destination-run-region=$REGION \
  --destination-run-path=/events \
  --event-filters=type=google.cloud.storage.object.v1.finalized \
  --event-filters=bucket=p4u-media-private \
  --service-account=$EV_SA
```

The worker ignores everything except `sheets/<id>/originals/*`, so its own
previews and zips don't trigger more work. Its health check is `GET /health`
(Cloud Run reserves `/healthz`).

## 5. Scheduled jobs (Cloud Scheduler)

```bash
SECRET=<CRON_SECRET from step 2>
gcloud scheduler jobs create http p4u-followup-digest --location=$REGION \
  --schedule="30 8 * * *" --time-zone="Asia/Kolkata" \
  --uri=$APP/api/internal/cron/followup-digest --http-method=POST \
  --headers=x-cron-secret=$SECRET
gcloud scheduler jobs create http p4u-lead-nudges --location=$REGION \
  --schedule="0 * * * *" --time-zone="Asia/Kolkata" \
  --uri=$APP/api/internal/cron/lead-nudges --http-method=POST \
  --headers=x-cron-secret=$SECRET
# Daily at midnight IST: invoice reminders, review requests, search ranking.
for job in invoice-reminders review-requests rank-scores; do
  gcloud scheduler jobs create http p4u-$job --location=$REGION \
    --schedule="0 0 * * *" --time-zone="Asia/Kolkata" \
    --uri=$APP/api/internal/cron/$job --http-method=POST \
    --headers=x-cron-secret=$SECRET
done
```

The jobs were created paused, because the cron endpoints only exist once this
branch is deployed. After deploying, turn them on:

```bash
gcloud scheduler jobs resume p4u-followup-digest --location=$REGION
gcloud scheduler jobs resume p4u-lead-nudges --location=$REGION
for job in invoice-reminders review-requests rank-scores; do
  gcloud scheduler jobs resume p4u-$job --location=$REGION
done
# Score profiles right away instead of waiting for midnight:
gcloud scheduler jobs run p4u-rank-scores --location=$REGION
```

Both jobs are safe to retry: a repeated run in the same period sends nothing
twice.

### Plans & billing (Cashfree)

Studio plans use Cashfree Subscriptions (UPI Autopay) on the same merchant
account as SalonOS. Keys are copied from SalonOS's Secret Manager
(`salio-api-CASHFREE_*_TEST` / `_LIVE`, project `flawless-augury-515403-j4`)
into the app env as `CASHFREE_CLIENT_ID`, `CASHFREE_SECRET`,
`CASHFREE_CLIENT_ID_LIVE`, `CASHFREE_SECRET_LIVE`. Admin -> Plans & billing
switches new checkouts between test and live at runtime.

1. In the Cashfree dashboard (Developers -> Webhooks), add
   `https://photographers4u.com/api/webhooks/cashfree` for subscription events,
   next to SalonOS's URL. Each app ignores the other's subscriptions: P4U ids
   start with `p4u_`, and P4U re-reads every event from Cashfree (subscription
   on a `p4u_` plan, payment listed on that subscription) before applying it.
2. Nightly reconcile, in case a webhook is missed:

```bash
gcloud scheduler jobs create http p4u-billing-reconcile --location=$REGION \
  --schedule="30 0 * * *" --time-zone="Asia/Kolkata" \
  --uri=$APP/api/internal/cron/billing-reconcile --http-method=POST \
  --headers=x-cron-secret=$SECRET
```

### Admin notifications (scheduled)

Admin -> Notifications sends an announcement to one user or to everyone
(bell + push). "Send now" goes out straight away; scheduled ones are sent by
this job, so they leave up to 5 minutes after their time:

```bash
gcloud scheduler jobs create http p4u-broadcasts --location=$REGION \
  --schedule="*/5 * * * *" --time-zone="Asia/Kolkata" \
  --uri=$APP/api/internal/cron/broadcasts --http-method=POST \
  --headers=x-cron-secret=$SECRET
```

Run `pnpm db:indexes` after deploying (new `admin_broadcast` collection).
Each run claims a due notification atomically before sending, so overlapping
runs or retries never send twice. A send interrupted by a crash or restart
stays "Sending" in the history and is not retried, because a retry would
notify everyone again.

## Contact Sheet (Milestone F)

Contact Sheet uses the private bucket, the media worker and the zip
endpoint set up above. After deploying F:

1. **Redeploy the media worker.** It now also makes previews for edits
   (`sheets/<id>/edits/` → `edit-previews/`, `edit-thumbs/`, never
   watermarked). Run the same `gcloud run deploy p4u-media ...` command.
2. **Re-apply the private bucket CORS** above. `Range` is now exposed, so an
   interrupted browser upload resumes where it stopped instead of from 0.
3. **App env:** `MEDIA_WORKER_URL=https://p4u-media-947929980812.asia-south1.run.app`
   (the app calls `/zip` with its service account's ID token).
4. Run `pnpm db:indexes` (new `studio_sheet` / `studio_sheet_photo`
   collections and the `sheet_submitted` notification type).

Zips are built by the worker while the app waits in the background; the
sheet records `building` / `ready` / `failed` and the page polls. A server
restart mid-build leaves a stale row that expires after 65 minutes. If zips
get large or restarts frequent, move this to **Cloud Tasks** (retries,
survives restarts) or a **Cloud Run Job** per zip.
