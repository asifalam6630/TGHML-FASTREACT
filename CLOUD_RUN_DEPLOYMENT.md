# Turag Planning Board — Cloud Run Authentication Backend

This repository keeps the React/Vite frontend on GitHub Pages and runs the Express authentication API on Google Cloud Run. Portal accounts, sessions, and revoked session IDs are persisted in the Firebase project's configured Firestore database.

## 1. Deploy the backend to Cloud Run

Prerequisites:
- A Google Cloud project with billing enabled.
- Cloud Run, Cloud Build, Artifact Registry, and Secret Manager APIs enabled.
- The Firebase project configured in `firebase-applet-config.json`.
- A Cloud Run runtime service account with the **Cloud Datastore User** role (`roles/datastore.user`) on that Firebase project. The service uses Application Default Credentials; do not upload a service-account JSON key.

Enable the required Google Cloud APIs (and confirm billing is active):

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --project=steadfast-quarter-xcxst
```

Create a 32-byte signing secret and store it in Secret Manager:

```bash
openssl rand -hex 32
gcloud secrets create turag-auth-session-secret --replication-policy=automatic
printf '%s' 'PASTE_THE_GENERATED_64_CHARACTER_SECRET' | gcloud secrets versions add turag-auth-session-secret --data-file=-
```

Create a dedicated runtime service account and grant Firestore access:

```bash
gcloud iam service-accounts create turag-planning-auth
gcloud projects add-iam-policy-binding steadfast-quarter-xcxst \
  --member="serviceAccount:turag-planning-auth@steadfast-quarter-xcxst.iam.gserviceaccount.com" \
  --role="roles/datastore.user"
```

From the repository root, deploy the Express service (the app listens on Cloud Run's `PORT`):

```bash
gcloud run deploy turag-planning-auth \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --service-account turag-planning-auth@steadfast-quarter-xcxst.iam.gserviceaccount.com \
  --max 1 \
  --set-env-vars NODE_ENV=production,CORS_ALLOWED_ORIGINS=https://asifalam6630.github.io \
  --set-secrets AUTH_SESSION_SECRET=turag-auth-session-secret:latest
```

The service is intentionally configured with one maximum instance because account authorization is cached in each running process and rehydrated from Firestore on startup. Firestore writes are durable; this limit avoids stale per-instance authorization caches until the API is changed to read-through for every authorization decision.

Copy the Cloud Run service URL from the deployment output. Check that `https://YOUR-CLOUD-RUN-URL/healthz` returns JSON with `ok: true`.

## 2. Configure the GitHub Pages frontend

In GitHub, open **Settings → Secrets and variables → Actions → Variables → New repository variable**.

Create this variable:

- Name: `VITE_API_BASE_URL`
- Value: the Cloud Run service URL, for example `https://turag-planning-auth-xxxxx-uc.a.run.app` (no trailing slash)

The GitHub Pages workflow injects this variable at Vite build time. Push/merge the frontend changes to `main` to trigger a new Pages build.

## 3. CORS, HTTPS and cookies

- Cloud Run provides HTTPS.
- `CORS_ALLOWED_ORIGINS` must contain the exact frontend origin, without a trailing slash.
- The API returns credentialed CORS headers only for allow-listed origins.
- The portal session cookie is `HttpOnly; Secure; SameSite=None; Partitioned`.
- The frontend sends API calls with `credentials: include`, allowing the partitioned session cookie to be set and restored from the GitHub Pages site.

If you later use a custom frontend domain, add that exact origin to `CORS_ALLOWED_ORIGINS` and redeploy.

## 4. Firestore persistence

The backend uses Application Default Credentials and the database ID in `firebase-applet-config.json`. It persists:
- `portalAccounts`: salted scrypt password hashes and account profiles.
- `portalSessions`: active and historical portal sessions.
- `revokedPortalSessions`: revoked session IDs.
- `portalMeta/global`: first-time setup claim state.

The Cloud Run runtime service account must have Firestore access to the configured named database. Existing browser-side Google authentication and Firestore user/profile records remain unchanged.

## 5. Image paths

Login background and TURAG logo URLs now use Vite's `BASE_URL`, so GitHub Pages resolves them beneath `/TGHML-FASTREACT/` instead of the domain root.

## Important

Do not commit `.env`, service-account keys, database credentials, or the session signing secret. The first-time portal setup endpoint is intentionally one-time; complete the initial admin setup after the API is live.
