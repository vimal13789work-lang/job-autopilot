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
