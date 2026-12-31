# Naam Jaap

Naam Jaap is a lightweight, mobile-first Jaap counter web app with a **Guest** mode (no account needed) and an optional **Signed-in** mode for cloud sync and extra features.

Live app: https://namjaap.netlify.app

---

## Modes

### Guest
- Count jaap with a selected mantra
- Local-only data (device storage)

### Signed-in (Firebase Auth)
- Cloud-backed history + sync across devices
- Insights and Experience settings saved to the account

---

## Key Features
- Tap-to-count jaap
- Multiple mantras
- Target setting + celebration on reaching target (once per day)
- History panels:
  - By Date (newest → oldest)
  - By Mantra (all-time totals)
  - Mantra filter for History (By Date)
- Insights:
  - Pie chart + bar chart
  - Built-in ranges (Today / 7 / 30 / All time)
  - Manual date range selection (future dates disabled)
- Share:
  - Share today’s session image
  - Share a selected day (within last 30 days, only days with jaap data)
  - High-resolution export (6x)
- Experience settings:
  - Silent mode (master mute for vibration + bells)
  - Tap bell + mala bell
  - Wake lock (keep screen awake when supported)
  - Day / Night theme toggle (default Night)
- PWA support (Add to Home Screen)
- Safari hardening improvements (service worker caching + persistence best-effort)

---

## Tech Stack
- Single-file app: `index.html` (HTML + CSS + vanilla JS)
- Firebase (Auth + Firestore) via Firebase compat SDK
- Netlify hosting
- Service worker: `naam-jaap-counter-web.sw.js`
- Manifest: `naam-jaap-counter-web.manifest.json`

---

## Project Structure
- `index.html` — app UI + logic
- `assets/icons/` — PWA icons
- `naam-jaap-counter-web.manifest.json` — PWA manifest
- `naam-jaap-counter-web.sw.js` — service worker
- `_headers` — Netlify cache-control headers
- `CHANGELOG.md` — version history

---

## Local Development

This app should be served over HTTP(S) (not `file://`) for Firebase + service worker to work.

Example (pick one):
```bash
python3 -m http.server 8080
```
Then open:
- http://localhost:8080

---

## Deployment (Vercel)
1. Upload/import this folder in Vercel (Framework Preset: **Other**).
2. `vercel.json` sets `Cache-Control: no-cache, no-store, must-revalidate` for `index.html`, `naam-jaap-counter-web.sw.js`, and `naam-jaap-counter-web.manifest.json`.
3. Add your Vercel domain (e.g. `your-app.vercel.app` and any custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**.
4. Optional custom branded Inbox emails via `api/send-auth-email.js` (falls back automatically to Firebase default emails if omitted):
   - `FIREBASE_SERVICE_ACCOUNT`: Firebase Admin SDK service account JSON string
   - `APP_URL`: Your production URL (e.g. `https://your-app.vercel.app`)
   - `EMAIL_FROM`: Verified sender (e.g. `Naam Jaap <noreply@yourdomain.com>`)
   - `EMAIL_REPLY_TO`: Optional reply-to email
   - Email provider (choose one):
     - **Resend**: `RESEND_API_KEY`
     - **Custom SMTP**: `SMTP_HOST`, `SMTP_PORT` (`465` or `587`), `SMTP_USER`, `SMTP_PASS`

## Deployment (Netlify)
1. Deploy the folder to Netlify (drag/drop or Git integration).
2. Ensure `_headers` is deployed so `index.html` and the service worker are not cached incorrectly.
3. In Firebase Console:
   - Add your Netlify domain to **Authorized domains** for Auth.
   - Configure **Action URL / Redirect URLs** (email verification / password reset) to your Netlify site.

---

## Firebase Notes

### Auth
- Uses Email/Password auth.
- Email verification is used as a gate for signed-in features.

### Firestore (Security Rules)
Make sure rules restrict data to the signed-in user, e.g.:
```txt
match /users/{userId}/{document=**} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}
```

---

## Versioning
- Versions are tracked in `CHANGELOG.md` with tags like `v1.1.1`.
- Git tags are pushed to GitHub for each release.

---

## License
Private project (no license specified yet).

