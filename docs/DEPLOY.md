# Deploying the web app with subscriptions

This guide puts the web app live at **https://jobs.privacy360.online** on Cloudflare Pages and turns on paid plans using Firebase (Firestore) for licences. Everything here uses free tiers; the only running cost is the domain you already own.

```mermaid
flowchart LR
  U["User's phone"] -- "app files" --> CF["Cloudflare Pages<br/>jobs.privacy360.online"]
  U -- "UPI payment<br/>(email in note)" --> OWNER["Owner's UPI app"]
  OWNER -- "payment alert" --> ADMIN["Owner's laptop<br/>npm run license -- grant"]
  ADMIN -- "service account" --> FS[("Firestore<br/>licenses/{hash}")]
  U -- "read one licence by hash" --> FS
```

| Piece | Service | Cost |
|---|---|---|
| App hosting, HTTPS, DDoS protection | Cloudflare Pages (Free) | ₹0 (500 deploys/month) |
| Licence store | Firebase Spark plan, Cloud Firestore | ₹0 (no card needed; 50,000 reads and 20,000 writes per day) |
| Payments | UPI to your own UPI ID | ₹0 |
| Domain | privacy360.online (already owned) | Your yearly renewal |

On the Spark plan Google does not bill you: if a daily quota were ever exceeded, Firestore simply pauses until it resets. Each user's app reads its licence at most about twice a day, so tens of thousands of users stay well within the free reads.

## 1. Firebase (licence store)

Sign in to the Firebase console with **vimal13789.work@gmail.com**.

1. **Create a project** at <https://console.firebase.google.com> (for example `job-autopilot-licences`). Analytics is not needed. The project stays on the free **Spark** plan.
2. **Create the database:** *Build → Firestore Database → Create database* → **production mode** → location **asia-south1 (Mumbai)**.
3. **Set the rules:** open the *Rules* tab, replace everything with the contents of [`firebase/firestore.rules`](../firebase/firestore.rules), and press **Publish**. These rules let anyone read one licence by its exact hash, block listing, and block all writes from the internet.
4. **Get the web settings:** *Project settings → General → Your apps → Add app → Web*. Copy `projectId` and `apiKey`.
5. **Restrict the web key** (recommended): in Google Cloud Console → *APIs & Services → Credentials*, open the browser key and set
   - *Application restrictions:* **Websites**, add `https://jobs.privacy360.online/*`
   - *API restrictions:* **Cloud Firestore API** only.
6. **Create the admin key:** *Project settings → Service accounts → Generate new private key*. Save the file as `firebase-service-account.json` in your local `job-autopilot` folder. It is git-ignored. **Never upload, share or commit this file**: it can change licences. On macOS/Linux run `chmod 600 firebase-service-account.json`.

## 2. App settings

Edit [`web/js/config.js`](../web/js/config.js):

```js
export const CONFIG = {
  licensingEnabled: true,
  firebaseProjectId: 'job-autopilot-licences',   // from step 1.4
  firebaseApiKey: 'AIza...',                     // from step 1.4 (public by design)
  priceInr: 99,
  planDays: 30,
  trialDays: 7,
  upiId: 'yourname@okaxis',                      // where customers pay
  payeeName: 'Job Autopilot',
  supportContact: '',                            // optional: WhatsApp number or email
};
```

Commit and push. Everything in this file is public; it contains no secrets.

## 3. Cloudflare Pages (hosting)

1. In the Cloudflare dashboard: *Workers & Pages → Create → Pages → Connect to Git*, and choose `vimal13789work-lang/job-autopilot` (private repositories work).
2. Build settings: **Framework preset:** None · **Build command:** *(leave empty)* · **Build output directory:** `web`.
3. Deploy. The site appears at `https://<project>.pages.dev`.
4. *Custom domains → Set up a custom domain* → `jobs.privacy360.online`.
   - If `privacy360.online` already uses Cloudflare DNS, the record is added for you.
   - Otherwise, at your domain registrar add a **CNAME** record: name `jobs`, value `<project>.pages.dev`.
   HTTPS is issued automatically.

The file [`web/_headers`](../web/_headers) makes Cloudflare send strict security headers (Content-Security-Policy, HSTS, no framing, no referrer). Every push to `main` redeploys automatically.

> The GitHub Pages workflow in `.github/workflows/pages.yml` is an alternative host. If you use Cloudflare, you can leave GitHub Pages switched off.

## 4. Selling a plan

1. The customer opens **Plan** in the app and taps **Pay ₹99 with UPI**. Their UPI app opens with the amount and a note containing their email.
2. You receive the payment (for example, a MacroDroid alert from your UPI app's notification).
3. On your laptop, in the project folder:

   ```bash
   npm run license -- grant customer@example.com 30    # 30 days; extends an active plan
   npm run license -- check customer@example.com
   npm run license -- revoke customer@example.com
   ```

4. The customer presses **Activate** (or just reopens the app) and the plan is on.

Only `sha256("job-autopilot:" + email)` and the expiry date are stored in Firestore. Customer emails, names and phone numbers are never stored online.

## 5. What happens for users

| State | Search for new jobs | Everything else (saved jobs, tailoring, reminders, backups) |
|---|---|---|
| Free trial (first 7 days) | ✓ | ✓ |
| Trial or plan ended | ✗ (prompted to subscribe) | ✓, their data is never locked away |
| Active plan | ✓ | ✓ |

## Honest limits

- The app runs entirely in the browser and its code is public, so a determined programmer could remove the licence check from their own copy. This keeps honest users honest; it is not DRM. A server-side check (for example a Cloudflare Worker) could be added later if needed.
- The free trial is counted on the device, so clearing browser data restarts it.
- Anyone who knows a customer's exact email could compute its hash and see whether it has an active plan (but not who the customer is from the hash alone).
