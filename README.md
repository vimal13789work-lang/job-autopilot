<div align="center">

# Job Autopilot

**Your CV in, matching jobs out, applications sent on your terms.**

A privacy-first job search assistant that reads your CV, finds matching openings in the cities you choose, asks for your approval (or auto-approves after a delay you set), and helps you apply, with everything stored on your own device.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.12-339933?logo=nodedotjs&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Runs locally](https://img.shields.io/badge/runs-100%25%20locally-6f42c1)
![Tests](https://img.shields.io/badge/tests-passing-brightgreen)
![Portal](https://img.shields.io/badge/portal-LinkedIn%20Easy%20Apply-0A66C2?logo=linkedin&logoColor=white)
![Portal](https://img.shields.io/badge/portal-Naukri-4A90E2)

<img src="docs/images/approvals.png" alt="Approvals board with matched jobs and their scores" width="860">

</div>

---

## Contents

- [Why Job Autopilot](#why-job-autopilot)
- [Two ways to use it](#two-ways-to-use-it)
- [Features](#features)
- [Web app (mobile)](#web-app-mobile)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [First-time setup](#first-time-setup)
- [Configuration](#configuration)
- [Screenshots](#screenshots)
- [Security and privacy](#security-and-privacy)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [FAQ](#faq)
- [Responsible use](#responsible-use)
- [License](#license)

---

## Why Job Autopilot

Applying for jobs is repetitive: search the same keywords in several cities, open each listing, check whether it fits, then fill in the same form fields again and again. Job Autopilot handles the repetition while keeping you in control:

- **You decide what gets sent.** Every job waits for your approval unless you opt into auto-approval.
- **Nothing is guessed.** If a form asks something you haven't answered, the application pauses and asks you.
- **Your data stays with you.** It runs entirely on your computer, with no account, no cloud server and no password ever entered into the app.

## Two ways to use it

| | **Web app** (phone or browser) | **Desktop app** (laptop) |
|---|---|---|
| Install | Open the link, tap *Add to Home screen* | Node.js + `npm start` |
| Runs on | Any phone or computer | Windows, macOS, Linux |
| Finds and scores jobs | ✓ LinkedIn and Naukri built in, no key (JSearch/Adzuna optional) | ✓ LinkedIn and Naukri |
| Approve / reject, daily goal | ✓ | ✓ |
| Applies automatically | – (opens the listing; you apply and tap *Mark applied*) | ✓ Naukri and LinkedIn Easy Apply |
| CV tailoring tips, cover letters | ✓ | – |
| Skill Hub (gaps + courses), dashboard, reminders | ✓ | – |
| Password lock, backup and restore | ✓ | – |
| Where your data lives | Your browser (IndexedDB) | `~/.job-autopilot/` |
| Server needed | None: static files on GitHub Pages | None |

## Features

| | |
|---|---|
| **Works with any CV** | Upload PDF, Word (DOCX) or plain text from any field: software, finance, sales, HR, engineering, healthcare and more. Name, contact details, experience, job titles and skills are extracted automatically. |
| **Multi-city search** | Pick any number of cities in one click (Delhi, Noida, Greater Noida, Gurugram, Dehradun, Bengaluru, Remote…) or type your own. Change them any time. |
| **Match score (0–100)** | Each job is scored on skill overlap with your CV and title similarity, with matched and missing skills shown side by side. |
| **Manual or auto approval** | Approve or reject each job yourself, or let jobs auto-approve after a delay you choose (10 seconds to 7 days), with the option to reject before then. |
| **Daily limit** | Cap applications per day (1–50) with randomised gaps between them. |
| **LinkedIn Easy Apply** | Fills multi-step forms from your saved answers, uploads your CV when asked and unticks "follow company". |
| **Never guesses** | Unknown or sensitive questions pause the application and appear under **Needs input**. Your answer is remembered for next time. |
| **Full history** | See every application with company, location, date and time, match score, and whether it was auto-approved. Jobs that could not be applied to are listed separately with the reason. |
| **In-hand salary** | Every offer shows its estimated monthly take-home automatically (new tax regime), side by side in **Compare offers**. |
| **Saved searches** | Save any job search in one tap; new matching jobs are counted automatically after every search and shown on Home. |
| **Auto-archive** | Closed, dismissed and low-match jobs move to the **Archive** by themselves after a period you choose; restore any time. |
| **Clean CV PDF** | One tap turns your extracted profile into a neat one-page CV, saved as PDF on your device. |
| **Today's 5 questions** | A fresh set of interview questions from your CV skills appears on Home every day. |
| **All sources on one page** | LinkedIn, Naukri, Remotive (remote jobs open to India) and company career boards on Greenhouse and Lever need no key; Jooble and Careerjet need a free key or partner ID; JSearch and Adzuna stay optional. Every job lands in the same Jobs page, with a chip per source (with counts) to show one source at a time. |
| **Best jobs first** | Each company is tagged Product-based, Client / service-based, Startup or Recruitment agency (from a list of well-known companies and the wording of the listing; one tap corrects it). *Best overall* sorting adds your preferred company types, higher pay and fresher listings to the CV match. **Today's best picks** lists only jobs at or above your apply score (70% by default), as many as your daily goal, and approves them in one tap; auto-approve also skips anything below that score. |
| **Save jobs from anywhere** | A "Save to Job Autopilot" bookmark button (computer) and Share → Job Autopilot (Android, installed app) add any job page to the list, scored against your CV. |
| **Better picks** | Source health after each search (jobs per source, which failed and why); ⚡ *Apply early* alert and chip for strong matches posted in the last 24 hours; *Possibly a ghost job* flag for listings reposted for weeks; referral searches for your college alumni and ex-colleagues at the company; a "What CTC to ask for" range and script from your pay and real listings. |
| **Job at a glance** | Every job page starts with must-haves (✓/✗ against your skills), good-to-haves, work mode, experience fit, notice-period fit against yours, pay and warnings. Cards flag *Notice mismatch*; the Jobs page filters by office, hybrid or remote. |
| **Fill application forms** | A "Fill application form" bookmark fills name, email, phone, city, LinkedIn, experience, notice period and CTC on company career sites (Workday, Greenhouse, Lever and others). It never submits; the values live only inside the bookmark in your browser. |
| **Interview prep pack** | The day before an interview: a notification and one page with the job at a glance, company profile and briefing, likely questions, questions to ask them, the ATS check and your notes. |
| **Layoff news** | Headlines from the last 6 months that name the company and layoffs (GDELT, via `/api/news`, cached a day), shown on the job page with a note that name matching can be wrong. |
| **Telegram daily jobs** | In Online mode, link Telegram once; every morning (cron, 8:45 IST) the Worker searches LinkedIn and Naukri for your titles and cities and sends up to 5 new jobs, best skills match first. Stored on the server: chat id, titles, cities, skills only (Durable Object). Turn on by setting the Worker secret `TELEGRAM_BOT_TOKEN`; `/stop` ends it. |
| **Which CV works** | The CV downloaded before a job is marked Applied is noted on that job; the CV templates page shows replies, interviews and interview rate per CV. |
| **Hands-free interview** | In voice mode, hands-free listens by itself, checks the answer after 4 seconds of silence, reads the feedback, asks the interviewer's follow-up, and moves on. |
| **CV templates** | A CV templates page (CV → *CV templates*) with 37 templates: 20 for IT roles (full-stack, back-end, front-end, cloud and DevOps, architect, tech lead, data, AI-ML, QA, mobile, security, SAP, Salesforce, embedded, support, DBA, integration, fresher, one-page, two-column), two each for supply chain, sales and marketing, finance, HR and freshers, and general ones. All follow recruiter and ATS guidance (latest job first, one column, standard headings, real text); the two-column designs are marked not ATS-safe. Your uploaded CV fills them in; a details form asks only for what is missing (LinkedIn, summary, dates, numbers in achievements) and saves it on the device. **View** opens a full preview, **Download PDF** saves it. |
| **Company profile** | On every job: a short paragraph about the company from Wikipedia and Wikidata (what it does, headquarters, founded, employee count, industry, website), and typical pay for your experience level from the listings in your tracker, next to similar jobs elsewhere. Looked up by company name only through `/api/company` ([`worker/company.js`](worker/company.js)), cached for 7 days. |
| **Naukri auto-apply** | Searches Naukri in the app's browser for every title and city, scores each job against your CV, and applies with the Apply button using the profile and resume saved on your Naukri account. Questions from Naukri's apply chatbot (notice period, years with a skill, relocation, CTC…) are answered only from your saved answers; an unknown question stops that application without submitting and appears under **Needs input**. Jobs that go to a company website, and jobs you already applied to, are listed separately and never applied to twice. |
| **Pluggable portals** | Each portal is one file behind a common interface (LinkedIn and Naukri today), so Indeed and others can be added without touching the rest. |

## Web app (mobile)

A static, installable web app (PWA) in [`web/`](web). It has no server and no database to pay for: GitHub Pages serves the files, and each user's data lives only in their own browser.

<p align="center">
<img src="docs/images/web-home.png" alt="Dashboard with stats and reminders" width="200">
<img src="docs/images/web-jobs.png" alt="Jobs awaiting approval" width="200">
<img src="docs/images/web-job.png" alt="Job detail with CV tailoring and cover letter" width="200">
<img src="docs/images/web-hub.png" alt="Skill Hub with skill gaps and courses" width="200"> <img src="docs/images/web-hub-paths.png" alt="Skill Hub learning path" width="200">
</p>

| Feature | What it does |
|---|---|
| **On-device CV reading** | PDF, Word or text CVs are read inside the browser; the file is never uploaded. |
| **Job search** | LinkedIn and Naukri are built in and need no key: the site's Cloudflare Worker (`/api/jobs`, [`worker/jobs.js`](worker/jobs.js)) reads their public listings for your titles and cities (taken from your CV if you set none), results are cached for 30 minutes and rate limited per visitor, and a job already in your tracker is never added again. Optionally also uses the user's own free API key (JSearch, which covers LinkedIn, Indeed, Naukri and Glassdoor listings via Google Jobs, or Adzuna). You can also add any job manually. |
| **Approval** | Manual, or auto-approve after a delay you choose. |
| **CV tailoring** | For each job: coverage %, the employer's exact wording for skills you already have, what to put first, and honest gap notes. |
| **Cover letters** | Formal or short drafts built only from your real CV data; edit and copy. |
| **Skill Hub** | Courses, learning paths and interview prep picked for your CV. About 60 free and paid courses and certifications (Microsoft Learn, freeCodeCamp, Docker, Kubernetes, Linux Foundation, AWS, Google Cloud, Harvard CS50, Kaggle, Hugging Face, DeepLearning.AI, Coursera and Hindi YouTube channels), ranked to fill your skill gaps first. **Courses:** save, rate, notes, hide, share, compare up to three, add your own course, filters by skill, provider, format and length, sorting, progress slider, finish-by date and finish estimate. **Paths:** step-by-step routes to a role with "I know this" steps, a pinned goal path, target roles and weeks to finish. **My progress:** study timer and 25-minute focus sessions, daily goal, study days, streaks, 30-day heatmap, weekly summary, achievements, study journal, skill confidence, skills timeline, certificates with credential ID and expiry warnings (copy for CV or LinkedIn), monthly report and CSV export. **Interview prep:** questions per skill with what to cover, practised marks, your own answers, search, self-test, a timed mock interview, STAR story builder, HR round, questions to ask, your own questions, and upcoming interviews with a countdown and prep checklist. A *Next step* card says what to do today. |
| **Tracker tools** | Search and sort jobs, download the tracker as CSV (spreadsheet-safe), see earlier applications at the same company, copy job details, and get a course for each skill a job asks for. The home page shows a getting-started checklist, interviews this week and your learning streak; an offline notice appears when there is no internet. |
| **Messages and offers** | Ready-to-send drafts for each job (follow-up after applying, thank-you after the interview, LinkedIn referral request, withdrawal) built only from your real data; copy or open in your email app. Offer details (fixed, variable, joining bonus, joining date, office days, reply-by) with a side-by-side comparison and hike on your current CTC. Applications with no reply for 21+ days are flagged and can be closed in one tap. |
| **Answer bank, theme, backups** | Keep answers to common form questions (current and expected CTC, joining time, relocation, LinkedIn and GitHub links, why you are changing, strengths) with copy buttons. Light, dark or system theme. A home-page reminder when your last backup is more than 14 days old. |
| **Search and design** | One search box in the header (press `/`) finds jobs, courses, interview questions and app pages together. Lucide icons (ISC licence, only the 18 icons used, ~6 KB), bottom navigation on phones, side navigation on laptops and large tablets, wider layout on tablets, softer cards, focus rings and reduced motion when the device asks for it. A profile-strength meter on the home page shows what to add next. |
| **Look and feel** | A job-portal style familiar from the big job sites: top navigation bar with icons on laptops, company initials tile, blue job titles, a match pill and a NEW tag on each job, underlined status tabs and a coloured welcome band on the home page with your role, cities and top skills. |
| **Offline or online** | A switch in the top bar. *Offline* (default) keeps everything in the browser. *Online* asks the user to sign in with Google and keeps only a skills summary (skills, job titles, cities, keywords, years) in their own Firestore document, so it can be restored on another device; the CV never leaves the device. Hovering each option explains what it does. A dismissible *Save your progress* dialog offers sign-in on a new visit (again after 7 days if skipped). Going offline deletes the online copy. Setup: [docs/DEPLOY.md](docs/DEPLOY.md#4b-online-mode-with-google-sign-in-optional). |
| **Board, swipe and setup steps** | Jobs page has a *List* / *Board* switch: the board shows Ready to apply, Applied, Interview, Offer and Not selected as columns; drag a card (laptop) or use its menu (phone) to move it. On phones, swipe a job card right to approve or left to dismiss. *Getting started* on the home page is a numbered stepper with a progress bar and a *Next* button. |
| **Smarter CV reading** | Experience from job dates (overlaps counted once), LinkedIn/GitHub links, city, degrees, certifications, companies, notice period and languages; fills the answer bank. A **CV health check** scores the CV out of 100 with fixes and weak phrases, plus ready-to-paste LinkedIn/Naukri headline and summary. |
| **Job insights** | Work mode (remote/hybrid/on-site), experience asked vs yours, immediate-joiner flag, salary range vs your expected CTC, "Today" badge, duplicate listings, skills highlighted in the description, similar jobs, interview prep shortcut, referral tracker. |
| **Faster tracking** | Star jobs, dream companies highlighted, source/starred/salary filters, sort by salary, dismiss low matches, Undo after approve/dismiss, keyboard shortcuts (J/K/A/D/S), search on Naukri/LinkedIn/Indeed in a new tab, WhatsApp share, more message drafts (recruiter, negotiation, acceptance). |
| **Home and comfort** | Today's top matches, this week vs last week, invite friends, install-app button, quick light/dark switch, text size, back-to-top, snooze reminders. Skill Hub: quick filter chips (Hindi, free, certificate, AI, short), a free quick course each day, AI learning paths. |
| **Live course feed** || **Live course feed** | Extra Skill Hub courses come from `web/courses-feed.json` (free AI courses from Anthropic Academy, OpenAI Academy, Google Skills and Microsoft Learn to start). The app checks it every 12 hours and keeps a copy for offline use, so courses added to the file later appear without an app update, with a *New* badge for 60 days. Every entry is validated before it is shown. |
| **Job tools** | Hide companies (e.g. your current employer) and title words (Intern, Sales…) so searches skip them; ATS keyword check (words the description repeats that your CV lacks); add interviews and reminders to your phone calendar (.ics); a company card on every job (scam warnings, recruitment-agency notice, pay vs market, reply history); an application funnel with response rate and best sources; old listings flagged and dismissible in one tap. |
| **Interview prep** | One **Interview** tab for each company you applied to: a company snapshot built automatically from your jobs (openings, hiring activity, skills they ask for, pay seen in their listings vs the same role elsewhere, experience asked, how fast they replied to you), warnings for scam signs (fees, WhatsApp-only, "no interview") and agency postings, and one-tap links to reviews, salaries and real interview experiences. Questions come from your own CV lines, the skills on both your CV and the job, and the skill gaps; a timed mock interview checks every answer and shows **what you did well**, **where to improve and how**, and **what a strong answer covers**. Scores are kept so you can see your progress. |
| **Free AI (optional)** | Add your own free Google Gemini or Groq key to get questions written for your CV, a full review and a model answer for every mock answer, likely follow-up questions and a company briefing. The key stays on your device, requests go straight to the AI service, and your phone number, email and links are removed from the CV first (and the CV is only sent if you allow it). Without a key, everything works with the built-in questions and answer check. |
| **New job alerts** | Web app: optional automatic checks every 30 minutes to 6 hours with a notification for new good matches, so you can apply early (shows the API calls it will use). Desktop tool: **Alerts** button for desktop notifications when new jobs await approval, an application needs input, or applications go through. |
| **Subscriptions and admin page** | Optional paid plans (free trial, UPI payment, "I have paid" form). A private admin page (`#admin`, owner and invited admins only, enforced by Firestore rules) to approve payments, give plans of any length (including free and lifetime), see every customer with amount, payer UPI ID and dates, keep an uneditable history and export it to CSV, pause and resume plans, create coupon codes and publish an in-app announcement. |
| **Dashboard** | Applied today vs. goal, totals, response rate and an 8-week chart. |
| **Reminders** | Automatic follow-up after N days without a reply, interview reminders, custom reminders, optional notifications. |
| **Password lock** | AES-256-GCM encryption of everything on the device (PBKDF2, 600,000 iterations). |
| **Backup and restore** | One file, optionally password-encrypted, to move to a new phone. |
| **Offline** | Works offline after the first visit; installable on Android and iOS. |
| **Optional paid plans** | 7-day free trial, then a plan paid by UPI. Licences live in Firebase as email hashes only; off by default. |

### Publish it (free)

**Recommended:** Cloudflare Pages with your own domain, plus optional subscriptions through Firebase. Step-by-step guide: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

**Alternative: GitHub Pages**

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. The [Deploy web app](.github/workflows/pages.yml) workflow publishes `web/` to `https://<your-user>.github.io/job-autopilot/`.

GitHub Pages is free for public repositories. Private repositories need a paid GitHub plan for Pages.

### Try it locally

```bash
npm install
npm run web        # http://127.0.0.1:5173
```

## How it works

```mermaid
flowchart LR
  CV["Upload CV"] --> P["Extract profile<br/>skills, titles, experience"]
  P --> S["Search<br/>keywords × cities"]
  S --> M["Score each job<br/>0–100"]
  M --> A{"Approval"}
  A -- "Manual: you approve" --> Q["Queue"]
  A -- "Auto: after your delay" --> Q
  Q --> L{"Daily limit<br/>reached?"}
  L -- "No" --> E["Easy Apply<br/>with your answers"]
  E -- "Unknown question" --> N["Needs input<br/>you answer once"]
  N --> Q
  E --> D["Applied ✓<br/>logged with date & time"]
```

Searching uses LinkedIn's public listings, so your account is only used for the application itself. Applications run in a real browser window where **you** signed in, one at a time.

The full design (component diagram, job state machine, apply sequence and data model) is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Quick start

**Requirements:** [Node.js](https://nodejs.org) 22.12 or newer (current LTS) and Google Chrome (recommended; a bundled Chromium is used otherwise). Works on Windows, macOS and Linux.

```bash
git clone https://github.com/vimal13789work-lang/job-autopilot.git
cd job-autopilot
npm install
npm run setup     # downloads the browser engine used for applying
npm start
```

The terminal prints a private link such as `http://127.0.0.1:4870/?token=…` and opens it in your browser. **Do not share this link.**

To stop, press `Ctrl + C`. Run `npm start` again to continue where you left off.

## First-time setup

1. **CV**: upload your CV and review the extracted profile.
2. **Application answers**: fill in your phone number, city, experience, notice period, CTC and the Yes/No questions. Leave anything blank that you'd rather be asked about.
3. **Settings**:
   - choose your **locations** and **job titles/keywords**,
   - choose **Manual** or **Auto-approve** (with a delay),
   - set your **daily limit**,
   - press **Sign in** and log in to LinkedIn in the window that opens, then press **Check**.
4. Press **Start** at the top of the board.

## Configuration

All settings are edited in the board and validated before saving.

| Setting | Default | Range | Description |
|---|---|---|---|
| Locations | Delhi, Noida, Greater Noida, Gurugram, Dehradun | 1–20 | Cities searched every round |
| Keywords | From your CV | 0–15 | Job titles to search for |
| Posted within | Past week | day / week / month | Freshness filter |
| Minimum match score | 50 | 0–100 | Lower scores go to *Other → Low match* |
| Search every | 360 min | 30–1440 min | Interval between search rounds |
| Approval mode | Manual | manual / auto | Auto approves after the delay below |
| Auto-approve delay | 10 min | 10 s – 7 days | Time you have to reject a job |
| Daily limit | 10 | 1–50 | Maximum applications per day (Asia/Kolkata) |
| Gap between applications | 90–240 s | 30 s – 2 h | Randomised pause between applications |
| Easy Apply only | On | on / off | Other jobs are listed with a link to apply manually |
| Headless browser | Off | on / off | Run the browser window hidden |

Environment variables (optional): `PORT` (default `4870`), `JOB_AUTOPILOT_DATA_DIR` (default `~/.job-autopilot`).

## Screenshots

| Applied | Needs input |
|---|---|
| <img src="docs/images/applied.png" alt="Applied jobs with date, time and match score" width="420"> | <img src="docs/images/needs-input.png" alt="Questions waiting for your answer" width="420"> |

| CV profile | Settings |
|---|---|
| <img src="docs/images/cv.png" alt="Profile extracted from the CV" width="420"> | <img src="docs/images/settings.png" alt="Settings: cities, approval mode, daily limit" width="420"> |

## Security and privacy

| Area | Protection |
|---|---|
| **Your data** | CV, answers, history and browser session are stored only in `~/.job-autopilot/`, with owner-only file permissions. Nothing is uploaded anywhere, and the folder is git-ignored. |
| **Your password** | Never requested or stored. You sign in on LinkedIn's own site in a real browser window. |
| **Board access** | Listens on `127.0.0.1` only. Every request needs a 256-bit secret token held in an `HttpOnly`, `SameSite=Strict` cookie. |
| **Web attacks** | CSRF protection (custom header + origin check), DNS-rebinding protection (Host check), strict Content-Security-Policy, and no `innerHTML` anywhere. |
| **Uploads** | 5 MB limit; file type verified by its contents, not its name; stored under a random name. |
| **Input** | Every setting and answer is validated against strict schemas; unknown fields are rejected. |
| **Honest applications** | Sensitive questions (gender, religion, caste, disability, date of birth, ID numbers) and consent checkboxes are never filled automatically. |

Full threat model: **[docs/SECURITY.md](docs/SECURITY.md)**.

## Project structure

```text
job-autopilot/
├── src/
│   ├── index.js          # entry point
│   ├── server.js         # local API and board, security middleware
│   ├── engine.js         # search → score → approve → apply, limits, retries
│   ├── cv.js             # CV text extraction and profile parsing
│   ├── skills.js         # skill taxonomy across ~60 skill groups
│   ├── match.js          # 0–100 match score
│   ├── answers.js        # form question → answer (never guesses)
│   ├── browser.js        # single browser session, one task at a time
│   ├── schema.js         # input validation
│   ├── store.js          # atomic JSON store
│   └── portals/
│       ├── index.js      # portal registry
│       └── linkedin.js   # LinkedIn search + Easy Apply
├── public/               # desktop board UI (HTML, CSS, vanilla JS)
├── web/                  # mobile web app (PWA), deployed to GitHub Pages
│   ├── js/admin*.js      # admin page (loaded only on #admin) and its Firebase access
│   ├── js/core/          # CV parsing, matching, tailoring, insights, courses, licences, admin logic, encryption
│   ├── js/data/          # Skill Hub course catalogue
│   ├── js/db.js          # on-device IndexedDB storage, lock, backups
│   ├── js/search.js      # job sources (user's own API keys)
│   ├── js/config.js      # owner settings: pricing, UPI ID, Firebase (no secrets)
│   ├── _headers          # security headers for Cloudflare Pages
│   └── sw.js             # offline support
├── firebase/             # Firestore security rules for the licence store
├── scripts/              # web build, local server, licence admin tool
├── test/                 # mock LinkedIn, desktop and web test suites
└── docs/                 # architecture, security, screenshots
```

## Testing

```bash
npm test
```

- **Desktop:** the complete workflow against a **mock LinkedIn** (search, sign-in, multi-step Easy Apply, pausing on an unknown question, resuming after an answer, external jobs, daily limit and auto-approve timing) plus the security controls (token, CSRF, Host header, validation and spoofed uploads).
- **Web app:** PDF and Word CV reading under the strict CSP, a full journey in a real browser with the job API mocked (search, approve, apply, tailoring, reminders, skill gap, encrypted backup and restore, password lock), XSS and unsafe-link handling, encryption at rest, and offline use.

## Roadmap

- [x] CV parsing for any field (PDF, DOCX, TXT)
- [x] Multi-city search with match scoring
- [x] Manual and auto approval with configurable delay
- [x] Daily limit and randomised pacing
- [x] LinkedIn Easy Apply
- [x] Application history and activity log
- [x] Mobile web app (PWA) with on-device storage, password lock and backups
- [x] CV tailoring tips, cover letters, dashboard and reminders
- [x] Skill Hub: skill gaps with free and paid courses ranked for your CV
- [x] Naukri.com support (desktop auto-apply, web search)
- [x] Optional paid plans: free trial, UPI payment, Firebase licences (email hashes only)
- [ ] Export application history to CSV
- [ ] Indeed and other portals

## FAQ

<details>
<summary><b>Does my CV get uploaded to GitHub or a server?</b></summary>

No. Only the source code is on GitHub. Your CV, answers and LinkedIn session stay in `~/.job-autopilot/` on your computer.
</details>

<details>
<summary><b>Can the web app apply on LinkedIn automatically?</b></summary>

No. Browsers do not let a website fill in forms on another website, by design. The web app finds, scores and tracks jobs and prepares your cover letter; you apply on the listing and tap <b>Mark applied</b>. Automatic applying is available in the desktop app.
</details>

<details>
<summary><b>What happens to my data if I clear my browser?</b></summary>

The web app's data lives only in your browser, so clearing site data deletes it. Download a backup from <b>Data &amp; privacy</b> regularly.
</details>

<details>
<summary><b>Which email address is used when applying?</b></summary>

The one on your LinkedIn account, preselected by LinkedIn in the Easy Apply form.
</details>

<details>
<summary><b>What happens with jobs that don't have Easy Apply?</b></summary>

They appear under **Other** with a link, so you can apply on the company's website yourself.
</details>

<details>
<summary><b>Can a friend use it?</b></summary>

Yes. Each person runs their own copy with their own CV and LinkedIn login, so no data is shared between people.
</details>

<details>
<summary><b>Something failed during an application. How do I see why?</b></summary>

The reason appears on the job card, and a screenshot is saved in `~/.job-autopilot/screenshots/`.
</details>

## Responsible use

Automated activity can go against a job portal's user agreement, and portals may restrict accounts that behave like bots. Job Autopilot is designed to be conservative: manual approval by default, a low daily limit, randomised gaps and one action at a time. You are responsible for how you configure and use it. Keep the daily limit low and apply only to roles you genuinely want.

## License

[MIT](LICENSE)
