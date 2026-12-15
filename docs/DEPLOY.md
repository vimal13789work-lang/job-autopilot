# Deploying the web app with subscriptions

This guide puts the web app live at **https://jobs.privacy360.online** on Cloudflare Pages and turns on paid plans using Firebase (Firestore) for licences. Everything here uses free tiers; the only running cost is the domain you already own.

```mermaid
flowchart LR
  U["User's phone"] -- "app files" --> CF["Cloudflare Pages<br/>jobs.privacy360.online"]
  U -- "UPI payment" --> OWNER["Owner's UPI app"]
  U -- "I have paid: email + UTR" --> FS[("Firestore")]
  ADMIN["Admin page #admin<br/>(signed-in admins only)"] -- "approve, give plans,<br/>customers, history" --> FS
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
3. **Set the rules:** open the *Rules* tab, replace everything with the contents of [`firebase/firestore.rules`](../firebase/firestore.rules), and press **Publish**. These rules are what protect the admin data: anyone may read one licence by its exact hash and send an "I have paid" request; everything else (customers, payments, history, admins) is readable only by signed-in admins with a verified email.
   - Check them once in the *Rules Playground* (Rules tab): an unauthenticated `get` on `/grants/x` must be **denied**, and a `get` on `/licenses/<64 hex characters>` **allowed**.
4. **Get the web settings:** *Project settings → General → Your apps → Add app → Web*. Copy `projectId` and `apiKey`.
5. **Restrict the web key** (recommended): in Google Cloud Console → *APIs & Services → Credentials*, open the browser key and set
   - *Application restrictions:* **Websites**, add `https://jobs.privacy360.online/*`
   - *API restrictions:* **Cloud Firestore API**, **Identity Toolkit API** and **Token Service API** (the last two are for admin sign-in).
6. **Turn on admin sign-in:** *Build → Authentication → Get started → Sign-in method → Email/Password → Enable* (leave "Email link" off). Then *Users → Add user*: **vimal13789.work@gmail.com** with a strong password you do not use anywhere else. The owner email is written in both `firebase/firestore.rules` and `web/js/config.js` (`ownerEmail`); change both together if it ever changes.
7. **Optional, command-line admin key:** only needed for `npm run license`. *Project settings → Service accounts → Generate new private key*. Save the file as `firebase-service-account.json` in your local `job-autopilot` folder. It is git-ignored. **Never upload, share or commit this file**: it can change licences. On macOS/Linux run `chmod 600 firebase-service-account.json`.

## 2. App settings

Edit [`web/js/config.js`](../web/js/config.js):

```js
export const CONFIG = {
  licensingEnabled: true,
  firebaseProjectId: 'job-autopilot-licences',   // from step 1.4
  firebaseApiKey: 'AIza...',                     // from step 1.4 (public by design)
  ownerEmail: 'vimal13789.work@gmail.com',       // owner of the admin page
  priceInr: 9,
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

## 4. Selling a plan: the admin page

Open **https://jobs.privacy360.online/#admin** and sign in. There is no link to it anywhere in the app; bookmark it. The first time, use **Verify your email** (or **Forgot password**) so the account is verified; the rules refuse unverified accounts.

1. The customer opens **Plan**, taps **Pay ₹9 with UPI**, then fills **Already paid?** with their email, the 12-digit UPI transaction ID (UTR) and, optionally, the UPI ID they paid from.
2. On the admin page, **Requests** lists it with the amount, UTR, payer UPI ID and the time it arrived. Find the same UTR in your bank or UPI app, choose the plan length and press **Approve** (or **Reject**). If a UTR was already used before, the page warns you.
3. The customer presses **Activate** (or just reopens the app) and the plan is on.

| Tab | What it does |
|---|---|
| Overview | Active subscribers (and how many are free), requests waiting, money earned this month and in total, plans ending in 5 days |
| Requests | "I have paid" requests to approve or reject; recently handled ones |
| Give plan | Give or extend a plan by email: 1, 2, 3 or 6 months, 1 year or lifetime; paid by UPI, paid another way, or free for family and friends; amount, payer UPI ID, reference and a note. Also **Check**, **Pause / resume** (keeps the days left and gives them back later) and **End plan** |
| Customers | Every customer: active or not, plan, end date, total paid, last payment date and time, UPI ID; searchable |
| History | Every plan given, extended or ended, with date, time and which admin did it; cannot be edited; **Download CSV** for accounts |
| Coupons | Create codes that give a free plan (for example FRIENDS3M = 3 months), with how many people can use them and until when; turn off or delete. Customers enter a code under **Have a coupon?** on the Plan page; it arrives under Requests, and codes that are off, expired or used up are refused by the rules |
| Announce | A short banner shown on every user's Home page (for example a new feature or downtime); publish or hide |
| Admins | The owner adds or removes admins. Add their email here, then create their login under *Authentication → Users*; they verify their email on first sign-in |

**What is stored in Firestore:** for customers who pay or are given a plan, their email, plan, amount, the UPI ID they paid from and the transaction reference, with dates and times. Only admins can read it. The public licence record the app checks still holds only a hash and an expiry date. CVs, job data and API keys never leave the user's device.

The command line still works if you prefer it (with the key from step 1.7); it also adds the change to the history:

   ```bash
   npm run license -- grant customer@example.com 30 9  # 30 days, ₹9 received; extends an active plan
   npm run license -- check customer@example.com
   npm run license -- revoke customer@example.com
   ```



## 4b. Online mode with Google sign-in (optional)

Users choose **Offline** (default: everything stays in the browser) or **Online** in the top bar. Online mode signs them in with Google and keeps only a short summary in `users/{uid}`: skills, job titles, cities, search keywords and years of experience. The CV file, its text, contact details, jobs and API keys never leave the device. Going offline deletes that document and signs the user out.

1. Firebase console → **Authentication → Sign-in method → Add new provider → Google**. Turn it on, pick a support email, save. Open the Google provider again and copy the **Web client ID** under *Web SDK configuration*.
2. Firebase console → **Authentication → Settings → Authorized domains**: make sure `jobs.privacy360.online` is listed.
3. Google Cloud console (same project) → **APIs & Services → Credentials** → open the web client created by Firebase (*Web client (auto created by Google Service)*). Add `https://jobs.privacy360.online` under **Authorized JavaScript origins** and `https://jobs.privacy360.online/` under **Authorized redirect URIs**. Save.
4. Firestore → **Rules**: paste the updated `firebase/firestore.rules` (it adds the `users/{uid}` block) and publish.
5. Put the Web client ID in `googleClientId` in `web/js/config.js` and push. Until it is set, the *Continue with Google* button only says sign-in is coming soon and the app stays offline.

Sign-in works by redirect: the app sends the user to Google's account picker and Google returns an ID token in the address fragment, which Firebase Authentication exchanges for a session. No Google script is loaded into the app, so the strict Content-Security-Policy stays as it is.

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
- Anyone can send an "I have paid" request, so always match the UTR and amount in your bank app before approving. Requests never activate anything by themselves.
- Admin sessions are kept in memory only: closing the tab signs you out. Use a strong, unique password for admin accounts.

### Cloudflare Workers (new dashboard)

Cloudflare's dashboard now deploys static sites as **Workers with static assets** (Pages still works, but the create screen shows Workers first). The repo root has `wrangler.jsonc`, which serves the `web/` folder; `web/_headers` still applies.

1. **Workers & Pages → Create application → Import a repository (From Git repository)**, connect GitHub and pick `job-autopilot`.
2. Project name: `job-autopilot` (must match `name` in `wrangler.jsonc`). Leave the build command empty; keep the deploy command `npx wrangler deploy`.
3. Deploy. The site opens at `https://job-autopilot.<your-subdomain>.workers.dev`.
4. Worker → **Settings → Domains & Routes → Add → Custom domain** → `jobs.privacy360.online` (the domain must be on the same Cloudflare account).
5. Then restrict the Firebase web key to `https://jobs.privacy360.online/*` (step 5 above).

### Email alerts for new plan requests

The Worker (`worker/index.js`) emails the owner when a customer sends "I have paid" or a coupon. It can only email the one verified owner address, at most once per visitor every 10 minutes. Until the steps below are done, requests still arrive normally under **Admin → Requests**, and the admin page checks for new ones every minute (with a phone or desktop notification if you allow it).

1. Wait until `privacy360.online` shows **Active** in Cloudflare.
2. Domain → **Email → Email Routing** → enable it (Cloudflare adds the MX and SPF records).
3. **Destination addresses** → add `vimal13789.work@gmail.com` and click the link in the verification email.
4. The `send_email` binding `NOTIFY` in `wrangler.jsonc` (already added) lets the Worker send to the owner address only. Cloudflare deploys it automatically on every push.
5. Test: send a request from the Plan page. The email comes from `alerts@privacy360.online`; check Spam the first time and mark it "Not spam".
