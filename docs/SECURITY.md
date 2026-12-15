# Security & privacy

## Threat model

| Asset | Threat | Control |
|---|---|---|
| CV, phone, salary answers | Leak to others on the network or internet | Server binds to `127.0.0.1` only. No cloud, no telemetry. Data folder `0700`, files `0600`. `.gitignore` keeps data out of git. |
| Portal account (LinkedIn) | Password theft | The app never asks for or stores a password. Login happens in a real browser window on the portal's own site. Only the browser's own session files are kept, in the user's data folder. |
| Board / API | Another local program or a website you visit calls the API | 256-bit random token, given once in a terminal link, kept in an `HttpOnly; SameSite=Strict` cookie, compared in constant time. |
| Board / API | CSRF from a malicious web page | State-changing calls need a custom `X-Requested-With` header (forces a CORS preflight that is never allowed) and a matching `Origin`. Cookie is `SameSite=Strict`. |
| Board / API | DNS rebinding | Requests with a `Host` header other than `127.0.0.1:<port>` / `localhost:<port>` get `421`. |
| Board | XSS from job titles/descriptions scraped from the web | Data is inserted only with `textContent` (never `innerHTML`). Strict CSP: `default-src 'self'; script-src 'self'`, no inline script or style. Descriptions are stored as plain text. Links open with `noopener noreferrer`. |
| Server | Malicious CV upload | 5 MB limit, one file, extension allow-list **and** magic-byte check must agree (`%PDF-`, ZIP for DOCX, no NUL for TXT). Stored under a random name, never the uploaded name. Parsers read at most 15 PDF pages. Failed parses are deleted. |
| Server | Bad input | Every settings/answers payload is validated with strict zod schemas (unknown keys rejected, numeric ranges enforced, e.g. daily limit 1–50). Job IDs must match `^[a-z]+:\d+$`. JSON body limit 200 KB. |
| Server | Information leaks | No stack traces to the client, `x-powered-by` off, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, COOP/CORP same-origin. |
| User | Wrong or false answers sent to employers | The resolver answers only from the user's answer bank or clear CV facts. Unknown → stops and asks. Sensitive questions (gender, religion, caste, disability, DOB, Aadhaar/PAN/passport) are never auto-answered. Required consent checkboxes are never ticked automatically. Skills not in the CV are answered as 0 years. |
| Supply chain | Vulnerable dependencies | Small dependency set (express, multer, zod, mammoth, pdf-parse, node-html-parser, playwright). `npm audit` clean at release. Lockfile committed. |

## Account safety (please read)

Automating job portals can go against their user agreements, and portals may limit or restrict accounts that act like bots. To keep risk low the app:

- defaults to **manual approval** and **10 applications per day** (max 50),
- waits a **random 90–240 s** between applications and does one thing at a time,
- searches using public listings, so your account is used only for the actual application,
- stops a search round when the portal signals rate limiting.

You decide how aggressive to be. Keeping the daily limit low is the safest choice.

## Your data

Everything lives in `~/.job-autopilot/` (Windows: `C:\Users\<you>\.job-autopilot\`):

| File | Contents |
|---|---|
| `store.json` | Settings, answers, parsed profile, jobs, activity |
| `secret.json` | Board access token |
| `uploads/` | Your latest CV (older ones are deleted on re-upload) |
| `browser-profile/` | The browser session you logged in with |
| `screenshots/` | Screenshots taken when an application fails |

To remove everything, stop the app and delete that folder. To sign the app out of LinkedIn, delete `browser-profile/` (or log out in the browser window).

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository instead of a public issue.

## Web app (PWA)

| Asset | Threat | Control |
|---|---|---|
| CV, profile, notes, API keys | Server breach or operator access | There is no server. GitHub Pages only serves static files; all data is in the user's browser (IndexedDB). The CV is read in the browser and never uploaded. |
| Data on a shared or lost device | Someone opens the browser | Optional password lock: AES-256-GCM, key from PBKDF2-SHA-256 with 600,000 iterations and a random salt. A verifier detects wrong passwords; the password itself is never stored. |
| Backup files | File is copied or leaked | Backups can be encrypted with their own password (same scheme). Restore rejects files that are not Job Autopilot backups. |
| The app page | XSS from job data fetched from APIs | Data is inserted only via `textContent`. A strict Content-Security-Policy (meta tag) allows scripts and styles only from the app itself, `connect-src` only to the job APIs, Firebase, and the two optional AI services (Gemini, Groq), and no `object`, `base-uri` or form targets. Tests confirm a malicious job title is rendered as text. |
| Links in job data | `javascript:` or other unsafe URLs | Only `http:` and `https:` links are kept; others are dropped. External links open with `noopener noreferrer`. |
| PDF parsing | Malicious PDF | pdf.js 4.10 (includes the fix for CVE-2024-4367) with `isEvalSupported: false`, run in a worker; only the first 15 pages are read; 5 MB limit; type checked by magic bytes. |
| Third-party code | Compromised CDN | No CDN: pdf.js and mammoth are vendored into `web/vendor/` and served from the same origin. |
| API keys | Leaking the user's keys | Keys stay on the device (encrypted when locked), are sent only to their provider with `credentials: 'omit'` and `no-referrer`, and are never part of exported plain text unless the user chooses an unencrypted backup. |
| Test hooks | Exposure in production | The test hook is attached only when the page is served from `127.0.0.1` or `localhost`. |

Limits to be aware of: clearing browser data deletes everything (use backups), and a forgotten password cannot be recovered.

## Subscriptions (optional)

| Asset | Threat | Control |
|---|---|---|
| Public licence check | Leak of who subscribed | The record the app reads (`licenses/{hash}`) holds only `sha256("job-autopilot:" + email)`, plan and expiry. |
| Customer billing data (email, amount, payer UPI ID, transaction ID, times) | Read by outsiders | Stored in `grants` and `payments`, which the rules let only admins read. Admin = signed in with Firebase Authentication, **verified email**, and either the owner email in the rules or listed in `admins/` (which only the owner can change). |
| Admin page | Discovered by users | Not linked anywhere and loaded only on `#admin`; but hiding is not the control: without an admin token every read and write is refused by the rules. |
| Licence records | Forged or edited licences | Only admins (or the owner's service-account script) can write; the rules check field names, plan values and server timestamps. |
| Subscription history | Tampering or cover-up | `grants` is append-only (update and delete denied); each record carries the server time and the admin's email, enforced by the rules. |
| Payment requests | Fake "I have paid" requests | Anyone may send one (validated: 12-digit UTR, sizes, status `pending`), but it activates nothing. Admins match the UTR in their bank app; reused UTRs are flagged. Customers cannot read requests back. |
| Coupons | Guessing or reusing codes | Codes are not readable by the public. A coupon request is accepted by the rules only if that exact code is on, not expired and not used up; each approval counts a use, and the rules refuse going over the limit. Approval stays manual. |
| Announcement | Defacement or script injection | Only admins can write it (280 characters, plain text); the app shows it with `textContent`, never as HTML. |
| Admin sessions | Token theft | Tokens are kept in memory only (never in storage or cookies); closing the tab signs out. Strict CSP blocks injected scripts. |
| Licence records | Enumeration | Public `get` only for a 64-character hex id; `list` is admin-only. |
| Admin key | Leak through the repository | `*service-account*.json` is git-ignored; the script warns if the key file is readable by other users. |
| Web key | Use from other sites | The Firebase web key is public by design; restrict it to `https://jobs.privacy360.online/*` and the Firestore, Identity Toolkit and Token Service APIs (see DEPLOY.md). |
| Users' data | Locked behind a paywall | An expired plan only blocks new searches. Saved jobs, notes, reminders and backups always stay available. |

Limits: the licence check runs in the browser, so it can be bypassed by someone editing their own copy of the code, and the trial is counted per device.

## Optional AI help

- The AI key is the user's own and is stored with the other keys on the device (encrypted when a password is set). It is sent only in a request header to the chosen provider, never in a URL, and requests use `credentials: 'omit'` and `no-referrer`.
- The CV is sent to the AI only when the user ticks "Let the AI read my CV"; email addresses, phone numbers, PIN codes and links are removed first (`redact()` in `web/js/core/prep.js`, covered by tests).
- Everything the model returns is cleaned, length-limited and rendered as text only (`cleanGrade`, `cleanQuestions`, `cleanCompany`), so a model reply cannot inject markup.
