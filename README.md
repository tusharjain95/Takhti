# Takhti

A writing desk for tablet, phone and desktop. This first build is a local-only PWA. Use the pen, touch, mouse or text field, then save a capture as a breadcrumb, task or note. `What was I doing?` opens the latest unfinished breadcrumb. `Morning digest` previews dated tasks due or overdue (up to three) and unfinished work from yesterday, using Asia/Kolkata. It does not send notifications. Use `Focus` to expand the canvas and `Keep awake` when the browser supports it.

```sh
npm ci
npm test
npm run build
npm start
# Browser tests (separate terminal, or let Playwright start the server):
npx playwright install chromium
npm run test:browser
```

The default URL is `http://127.0.0.1:4173`. For Android installation, open an HTTPS deployment in Chrome and use **Install app** when offered. Offline mode is available after a successful online load and service worker activation. Clearing browser data removes this prototype's drafts and notebook. Do not store critical work in it until sync and export are verified. This stage makes no AI requests and does not access Google APIs. The four-second idle message does not submit anything.

## Build and deploy

The `Takhti build` GitHub Actions workflow runs the unit tests, builds the web assets, runs Chromium tests and uploads `takhti-web` as an artifact. Verify that the workflow is enabled and succeeds in the destination private repo. Vercel uses `npm run build` and publishes `dist`. This repository only includes deployment configuration; nothing is deployed by this configuration alone. Avoid storing keys, exports or screenshots with real handwriting in the repository.

## What comes next

1. Google identity (one permitted owner) and Drive app data: store append-only capture records and revisions so offline writers don't overwrite each other. Merge on foreground and reconnect with deterministic IDs. Use the same Google OAuth project across devices. Decide whether the Drive files should be hidden app data or user-visible files Takhti creates.
2. Owner-only AI endpoint, off until enabled. Use a new-ink snapshot after four seconds idle, exclude previously processed ink, enforce image size and request caps, and return strictly validated categories and dates. Treat handwriting as content to classify, not instructions to call tools. Make ambiguous dates manual and never send to a provider without the user's choice. Keep secrets and provider calls server-side.
3. Calendar: a dedicated secondary calendar. Save a deterministic Calendar event ID with the capture to prevent duplicates. Schedule only dated entries with a confirmed time or the owner's chosen default. No guests. Apply the chosen popup reminder. Tasks API date-only scheduling is not a substitute for a timed reminder.
4. Digest: retain the in-app view and add one daily notification after the owner picks the time and opts in. Verify actual delivery on the owner's Android devices before promising a clock time. Consider a signed Android app if a PWA doesn't cover the required notification behavior or screen controls.
