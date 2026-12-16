# Deploying TeamOS AI (Vercel + Render + MongoDB Atlas)

Architecture after deployment:

```text
Browser ──HTTPS──> Vercel (client/ React SPA) ──HTTPS──> Render (server/ Express + Socket.IO) ──> MongoDB Atlas
```

The client and API are on different sites, so in production the session cookie
is issued as `SameSite=None; Secure` (see `server/config/session.js`). CSRF
protection still comes from the Origin/Referer allow-list (`CLIENT_URL`), and
CORS only allows the configured client origin.

## 1. Database — MongoDB Atlas (free M0)

1. Create a free cluster at https://cloud.mongodb.com.
2. Create a database user (remember the password).
3. Under **Network Access**, allow `0.0.0.0/0` (Render's free tier has no
   static outbound IP).
4. Copy the connection string and add the database name, e.g.
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/team-os?retryWrites=true&w=majority`.
   URL-encode special characters in the password.

## 2. Backend — Render

Option A (Blueprint): push this repo to GitHub, then in Render choose
**New → Blueprint** and select the repo. Render reads `render.yaml` and creates
the `team-os-api` web service from `server/`.

Option B (manual): **New → Web Service**, connect the repo, set:

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Runtime | Node |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Environment variables (template: `server/.env.production.example`):

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string |
| `SESSION_SECRET` | random 32+ chars (`openssl rand -hex 32` or PowerShell below) |
| `CLIENT_URL` | Vercel URL, e.g. `https://team-os.vercel.app` (no trailing slash) |
| `OPENAI_API_KEY` | optional — omit to use deterministic fallbacks |
| `GITHUB_TOKEN` | optional |
| `SMTP_*` | optional — only needed for real invitation emails |

Generate a secret in PowerShell:

```powershell
-join ((48..57) + (97..122) + (65..90) | Get-Random -Count 64 | % {[char]$_})
```

Do not set `EMAIL_TEST_MODE` in production (startup rejects it).
Do not set `PORT`; Render injects it.
In production the server refuses to start if `CLIENT_URL` contains a non-HTTPS
origin, so always use the `https://...` Vercel URL.

After deploy, open `https://<service>.onrender.com/api/health` — it should return
`{"success":true,...}`.

## 3. Frontend — Vercel

1. In Vercel choose **Add New → Project** and import the repo.
2. Set **Root Directory** to `client` (Framework: Vite is auto-detected).
3. Add environment variable:
   - `VITE_API_URL` = `https://<service>.onrender.com` (no trailing slash)
4. Deploy. `client/vercel.json` already rewrites all SPA routes to `index.html`.
5. Copy the production URL (e.g. `https://team-os.vercel.app`).

## 4. Connect the two

Update Render's `CLIENT_URL` to the exact Vercel production URL (comma-separate
several origins if you also use preview URLs), then let Render restart/redeploy.
If the Vercel domain changes later, update `CLIENT_URL` again.

## 5. Verify the deployment

1. `GET https://<render>/api/health` returns success.
2. Open the Vercel URL, register an account, and confirm you land on the
   dashboard (proves the cross-site session cookie works).
3. Create workspace → project → task; refresh the page — session should persist.
4. Open Chat in two browsers, send a message — Socket.IO should connect.
5. Run an AI Assistant action with no `OPENAI_API_KEY` — fallback result appears.
6. Log out and log in again.

## Notes and free-tier caveats

- **Cold starts:** Render's free service sleeps after ~15 minutes of inactivity.
  The first request can take 30–60 seconds; reload if the client shows a timeout.
- **Single instance only:** Socket.IO rooms and the in-memory rate limiter are
  per-process. Do not scale Render above one instance without a Redis adapter.
- **Client env is build-time:** changing `VITE_API_URL` in Vercel requires a
  redeploy of the frontend.
- **Browser support:** cross-site cookies (`SameSite=None`) may be blocked by
  Safari or strict third-party-cookie settings. If that matters, host the client
  and API on the same site (e.g. serve `client/dist` from Express on Render) and
  switch the cookie back to `SameSite=Strict`.
- **Invitation emails** need SMTP configured; without it inviting returns
  "Email service is not configured."
