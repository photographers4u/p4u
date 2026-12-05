# GCP setup: storage, media worker, scheduled jobs

One-time setup for Milestone B. Replace `PROJECT`, `REGION` (e.g.
`asia-south1`, Mumbai) and the domain where shown. Run in Cloud Shell or with
`gcloud` signed in as a project owner.

```bash
PROJECT=your-project-id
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
gcloud storage buckets create gs://p4u-public --location=$REGION \
  --uniform-bucket-level-access
gcloud storage buckets add-iam-policy-binding gs://p4u-public \
  --member=allUsers --role=roles/storage.objectViewer

# Private: Contact Sheet originals, previews, edits, zips.
gcloud storage buckets create gs://p4u-private --location=$REGION \
  --uniform-bucket-level-access --public-access-prevention
```

Browsers upload large files straight into the private bucket, so it needs CORS:

```bash
cat > cors.json <<EOF
[{"origin": ["$APP"], "method": ["PUT", "POST", "GET"],
  "responseHeader": ["Content-Type", "Content-Range", "x-goog-resumable"],
  "maxAgeSeconds": 3600}]
EOF
gcloud storage buckets update gs://p4u-private --cors-file=cors.json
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
gcloud storage buckets update gs://p4u-private --lifecycle-file=lifecycle.json
```

**Optional CDN.** Put a global external HTTPS load balancer with Cloud CDN in
front of `p4u-public`, e.g. on `media.photographers4u.com`. Until then, use
`https://storage.googleapis.com/p4u-public` as the media base URL.

## 2. Service account for the app (Hostinger)

```bash
gcloud iam service-accounts create p4u-app
SA=p4u-app@$PROJECT.iam.gserviceaccount.com
for B in p4u-public p4u-private; do
  gcloud storage buckets add-iam-policy-binding gs://$B \
    --member=serviceAccount:$SA --role=roles/storage.objectAdmin
done
# Lets the app sign upload/download URLs with its own key.
gcloud iam service-accounts keys create key.json --iam-account=$SA
base64 -i key.json | tr -d '\n'   # -> GCP_SA_KEY_B64
```

Then add these app env vars on Hostinger and redeploy:

```
STORAGE_PROVIDER=gcs
GCP_PROJECT_ID=<PROJECT>
GCP_SA_KEY_B64=<output above>
GCS_PUBLIC_BUCKET=p4u-public
GCS_PRIVATE_BUCKET=p4u-private
NEXT_PUBLIC_MEDIA_BASE_URL=https://storage.googleapis.com/p4u-public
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
gcloud storage buckets add-iam-policy-binding gs://p4u-private \
  --member=serviceAccount:$MEDIA_SA --role=roles/storage.objectAdmin

gcloud run deploy p4u-media --source . --region=$REGION \
  --service-account=$MEDIA_SA --no-allow-unauthenticated \
  --memory=2Gi --cpu=2 --timeout=3600 --concurrency=4 \
  --set-env-vars=APP_CALLBACK_URL=$APP/api/internal/media/processed,GCS_PRIVATE_BUCKET=p4u-private,MEDIA_WORKER_SECRET=<same as app>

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

gcloud eventarc triggers create p4u-media-finalized --location=$REGION \
  --destination-run-service=p4u-media --destination-run-region=$REGION \
  --destination-run-path=/events \
  --event-filters=type=google.cloud.storage.object.v1.finalized \
  --event-filters=bucket=p4u-private \
  --service-account=$EV_SA
```

The worker ignores everything except `sheets/<id>/originals/*`, so its own
previews and zips don't trigger more work.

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
```

Both jobs are safe to retry: a repeated run in the same period sends nothing
twice.

## 6. WhatsApp templates

Create each template in `src/config/whatsapp-templates.ts` on WaBridge. Use
category **Utility**, language **English**, and the exact `name` and body from
that file. Until a template is approved, its messages are skipped and email
and in-app alerts still go out.
