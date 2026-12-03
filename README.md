# ZAVIMORA — ZAVI TV (Uganda) starter

This is the first clean application foundation for the Zavi TV project. It includes:
- Responsive customer website and navigation
- Firebase email registration, sign-in and password-reset email
- User account screen
- Public catalogue loading for movies, series, radio stations and live channels
- Administrator content-entry interface protected by a Firebase custom claim (`admin`)
- Browser playback for authorised MP4/HLS video URLs and radio audio URLs
- Daily/weekly package display

## Important: this is not yet a production streaming/payment system

The following integrations are intentionally not faked:
1. MTN MoMo production collections and server-side payment verification
2. Airtel Money integration
3. Cloudflare R2 secure upload and video delivery
4. Server-side byte metering and allowance enforcement
5. Live broadcaster ingest/transcoding
6. Admin custom-claim provisioning

The package buttons currently show a notice and do NOT collect money or activate a package. The allowance display is not a live usage meter. Do not advertise the packages as active until the backend integrations are completed and tested.

## 1. Create/configure Firebase

1. Open https://console.firebase.google.com/ and create a new project for Zavi TV.
2. Add a Web App and copy its Firebase configuration.
3. Replace the placeholders in `firebase-config.js`.
4. In Firebase Authentication, enable Email/Password.
5. In Firestore Database, create a database.
6. Publish the rules from `firestore.rules`.
7. In Authentication settings, add your deployed website domain to Authorized domains.

Firebase client configuration is intended to be visible in a web app. Never place service-account JSON, private API keys, MTN API secrets, or Cloudflare secret tokens in this file or in GitHub.

## 2. Run locally

Because this uses JavaScript modules, serve the folder over HTTP rather than opening `index.html` directly.

For example, with Python installed:
```bash
python -m http.server 8000
```
Then open http://localhost:8000

Or use a local development server of your choice.

## 3. Deploy the static site

You can deploy this folder using Cloudflare Pages or GitHub Pages. For GitHub Pages:
- Commit `index.html`, `styles.css`, `app.js`, and `firebase-config.js` to the repository root.
- Enable Pages for the intended branch and root folder.
- Add the deployed domain to Firebase Authentication's Authorized domains.

## 4. Make an administrator

The website deliberately does not allow a visitor to make themselves an administrator.

A trusted operator must assign the Firebase custom claim `admin: true` to the administrator's Firebase Auth UID using the Firebase Admin SDK from a secure local environment or secured server. Never put Admin SDK code or a service-account key in the website repository.

Example trusted Node.js snippet (run only in a secured admin environment):
```js
await getAuth().setCustomUserClaims("FIREBASE_AUTH_UID", { admin: true });
```
After assigning the claim, sign out and sign back in. For an actual production setup, preserve any existing custom claims rather than overwriting them.

## 5. Firestore collections

The starter expects these collections:
- `users`
- `movies`
- `series`
- `radioStations`
- `liveChannels`
- `payments` (server-written)
- `usageRecords` (server-written)

Content fields:
- Movies/series: `title`, `description`, `posterUrl`, `streamUrl`, `category`, `published`, `createdAt`, `createdBy`
- Radio: `title`, `frequency`, `location`, `logoUrl`, `streamUrl`, `published`, `createdAt`, `createdBy`
- Live channels: `title`, `location`, `logoUrl`, `streamUrl`, `published`, `createdAt`, `createdBy`

Use only content and stream links you own or are licensed/authorised to distribute. The `frequency` field is descriptive; it does not turn an FM broadcast into an internet stream.

## 6. Next production milestones

- Build a trusted backend (Cloudflare Worker or equivalent) for signed uploads and private playback tokens.
- Integrate MTN MoMo Collections using official production credentials and webhook/callback verification. Never trust a browser payment-success message.
- Confirm MTN merchant ID `40609611` is eligible for online/API collections and settle-to-wallet arrangements with MTN before enabling it in production.
- Add Airtel Money only after its merchant onboarding.
- Meter bytes delivered by the streaming provider on the server and enforce package expiry/allowances server-side. Browser-only counters are not secure.
- Add video transcoding/adaptive bitrate and live ingest from approved broadcasters.
- Add monitoring, backups, audit logs, abuse controls, privacy notice, terms, and applicable Ugandan regulatory clearances before commercial launch.

## 7. Current subscription proposal

- Daily: UGX 1,000, 5 GB, 24 hours
- Weekly: UGX 5,000, 35 GB, 7 days

These are Zavi TV platform streaming allowances, not MTN/Airtel SIM data bundles. Storage cost, delivery cost, payment fees and unit economics must be validated before launch.
