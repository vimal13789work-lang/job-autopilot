# Architecture & System Design

## 1. Goal

Anyone uploads their CV (any field, any format). The app finds matching jobs in the cities they choose, asks for approval (or auto-approves after a delay), and applies through the job portal within a daily limit. Version 0.1 supports **LinkedIn Easy Apply**. Other portals plug in through one interface.

### Design principles

| Principle | What it means here |
|---|---|
| **Local-first** | Runs on the user's own computer. No cloud server, no shared database, no account with us. Each person runs their own copy. |
| **Human in the loop by default** | Manual approval is the default. Auto-approve is opt-in, with a delay so the user can still say no. |
| **Never guess** | Form questions are answered only from the user's own answers or facts in their CV. Unknown question → stop and ask. |
| **Never hold passwords** | The user logs in to the portal in a real browser window. The app only reuses that browser session. |
| **Gentle on the portal** | Daily cap (1–50), random gaps between applications, one browser action at a time, back-off on rate limits. |

## 2. Components

```mermaid
flowchart LR
  subgraph UserPC["User's computer (everything stays here)"]
    UI["Web board<br/>(public/)"] -- "127.0.0.1 only<br/>token cookie + CSRF header" --> API["HTTP API<br/>src/server.js"]
    API --> ENG["Engine<br/>src/engine.js"]
    API --> CV["CV parser<br/>src/cv.js + skills.js"]
    ENG --> MATCH["Matcher<br/>src/match.js"]
    ENG --> ANS["Answer resolver<br/>src/answers.js"]
    ENG --> REG["Portal registry<br/>src/portals/index.js"]
    REG --> LI["LinkedIn adapter<br/>src/portals/linkedin.js"]
    REG --> NK["Naukri adapter<br/>src/portals/naukri.js"]
    LI --> BR["Browser manager<br/>src/browser.js (mutex)"]
    ENG --> ST[("store.json<br/>0600")]
    CV --> UP[("uploads/<br/>CV file 0600")]
    BR --> PROF[("browser-profile/<br/>portal session")]
  end
  LI -- "public job listings<br/>(no login)" --> LIPUB["linkedin.com<br/>guest job API"]
  BR -- "Easy Apply in<br/>user's logged-in browser" --> LIWEB["linkedin.com"]
  NK -- "search page + Apply button<br/>+ chatbot, in user's browser" --> NKWEB["naukri.com"]
```

| Module | Responsibility |
|---|---|
| `server.js` | Local HTTP API + static board. Auth, CSRF, Host checks, validation, upload handling. |
| `engine.js` | Scheduler and state machine: search → score → approve → apply. Daily quota, auto-approve, retries, crash recovery. |
| `cv.js` / `skills.js` | Extract text (PDF/DOCX/TXT, sniffed by magic bytes), find name, contact, years, job titles and skills across ~60 skill groups in IT, finance, sales, HR, engineering, healthcare and more. |
| `match.js` | Score 0–100: 70 for skill overlap (job's skills that the CV has), 30 for title similarity with the user's keywords. |
| `answers.js` | Map a form question to an answer from the user's answer bank. Returns `null` when unsure. Never auto-answers sensitive questions (gender, caste, religion, ID numbers...). |
| `portals/*` | One file per portal with the same interface. |
| `browser.js` | One persistent Playwright context (the user's own Chrome if installed), one task at a time. |
| `store.js` | JSON store with atomic writes and owner-only file permissions. |

## 3. Job state machine

```mermaid
stateDiagram-v2
  [*] --> low_match: score < minScore
  [*] --> pending_approval: score >= minScore
  pending_approval --> approved: user says Yes / auto after delay
  pending_approval --> rejected: user says No
  low_match --> approved: user approves anyway
  approved --> applying: quota left and gap passed
  applying --> applied: confirmation seen
  applying --> needs_attention: unknown or invalid question
  applying --> external: no Easy Apply
  applying --> already_applied
  applying --> approved: login needed / first failure
  applying --> failed: second failure
  needs_attention --> approved: user answers the question
  failed --> approved: user retries
```

On restart, any job stuck in `applying` goes back to `approved`.

## 4. Main flows

### Search (every `searchIntervalMin`, or "Search now")

For each enabled portal × keyword × city: fetch the public listing (Easy Apply filter, date filter), skip jobs already in the store, fetch the description, score it, and save it as `pending_approval` or `low_match`. A rate-limit response stops the round. The next round runs at the next interval.

### Apply (one at a time)

```mermaid
sequenceDiagram
  participant E as Engine
  participant B as Browser (user session)
  participant P as Portal (LinkedIn)
  participant A as Answer resolver
  E->>E: quota left? gap passed? next approved job (highest score)
  E->>B: open job page
  B->>P: GET /jobs/view/{id}
  alt not logged in
    E-->>E: mark login needed, job back to queue, ask user to log in
  else no Easy Apply button
    E-->>E: external (user applies on company site)
  else Easy Apply
    loop each form step
      B->>A: question text
      A-->>B: answer or null
      alt any required question unanswered
        B->>P: discard the draft
        E-->>E: needs_attention + save question for the user
      else
        B->>P: Next / Review / Submit
      end
    end
    P-->>B: "Your application was sent"
    E-->>E: applied, next apply after random gap
  end
```

### Approval modes

- **Manual** (default): every job waits on the board for Yes/No.
- **Auto**: a job not rejected within `autoApproveDelaySec` (10 seconds to 7 days) becomes approved. History records `by: auto`.
- Both modes respect the **daily limit** (counted per calendar day in Asia/Kolkata) and the random **gap between applications**.

## 5. Data model (`~/.job-autopilot/store.json`)

```text
settings   locations[], keywords[], datePosted, approveMode, autoApproveDelaySec, dailyLimit,
           minScore, searchIntervalMin, applyGapSec{min,max}, maxResultsPerSearch, headless,
           paused, portals{linkedin{enabled, easyApplyOnly}, naukri{enabled}}
answers    phone, city, totalYears, noticePeriodDays, currentCtcLakh, expectedCtcLakh,
           authorizedToWork, needSponsorship, willingToRelocate, comfortableOnsite,
           hasBachelors, skillYears{}, custom[{question, answer}]
profile    name, email, phone, totalYears, titles[], skills[], suggestedKeywords[], cvFile
jobs       { "linkedin:<id>" | "naukri:<id>": { title, company, location, url, description, score, matched[],
           missing[], status, history[], appliedAt, questions[], lastError, attempts } }
questions  { normalized question: { question, jobs[] } }
log        last 500 events
runtime    lastSearchAt, nextSearchAt, nextApplyAt, login{portal: bool}
```

Everything is editable in the board. Cities and keywords are plain lists, so adding Bengaluru or Remote tomorrow is one click.

## 6. Adding a portal (Naukri, Indeed, ...)

Create `src/portals/<name>.js` exporting:

```js
module.exports = {
  id, name,
  search({ keyword, location, settings }) // -> [{ portalJobId, title, company, location, url, postedAt }]
  fetchDetails(job)                       // -> { description }
  loginUrl()                              // -> string
  checkLogin(page)                        // -> boolean
  apply(page, job, { answers, profile, cvPath })
                                          // -> { status: 'applied'|'needs_attention'|'external'|
                                          //      'already_applied'|'login_required'|'failed', questions?, message }
};
```

Register it in `src/portals/index.js` and add its switch to the settings schema. The engine, approvals, limits and board work unchanged.

## 7. Scaling and limits

- Single user per install by design. A friend runs their own copy with their own CV and login, so no one's data or account is ever shared.
- Throughput is limited on purpose (daily cap ≤ 50, one browser task at a time).
- The JSON store comfortably holds thousands of jobs. Moving to SQLite is a drop-in change inside `store.js` if ever needed.

## 8. Known limitations

- Portals change their pages. Selectors live in one file per portal and the test suite runs against a mock, so a breakage shows up as `failed` with a screenshot in `~/.job-autopilot/screenshots/` and is fixed in one place.
- Only "Easy Apply" jobs are applied automatically. Others are listed as `external` with a link.
- Automating a portal can go against its terms of use. See `SECURITY.md` → Account safety.

## 8b. One engine for both versions

Skill detection, CV parsing and match scoring exist **once**, in `web/js/core/` (`skills-data.js`, `skills.js`, `profile.js`, `match.js`), written as standard ES modules with no browser- or Node-specific code. The web app imports them directly; the desktop tool loads the very same files with `require()` (Node.js 22.12+ can load ES modules), through thin wrappers in `src/skills.js`, `src/match.js` and `src/cv.js`. A test checks that both sides get the identical functions, so a change in one place applies everywhere. Only platform code differs: reading files (Node vs browser), LinkedIn automation (desktop only) and storage.

## 9. Web app (PWA)

The web app in `web/` is a second front end for people who want to use their phone. It is plain static files (HTML, CSS, ES modules) with no build step and no server, deployed to GitHub Pages by `.github/workflows/pages.yml`.

```mermaid
flowchart LR
  subgraph Device["User's phone or browser (all data stays here)"]
    UI["UI<br/>js/app.js"] --> CORE["Core logic<br/>js/core/*"]
    UI --> DB["LocalDB<br/>js/db.js"]
    UI --> CVR["CV reader<br/>pdf.js · mammoth"]
    DB --> IDB[("IndexedDB<br/>optionally AES-256-GCM")]
    SW["Service worker<br/>sw.js"] -.offline cache.-> UI
  end
  PAGES["GitHub Pages<br/>static files only"] -- "HTML, JS, CSS" --> Device
  UI -- "search with the user's<br/>own API key" --> API["JSearch / Adzuna"]
```

| Module | Responsibility |
|---|---|
| `js/core/skills.js`, `skills-data.js` | Skill detection and the skill taxonomy: the single source for both apps (see "One engine for both versions"). |
| `js/core/profile.js` | CV text → profile (same parser as the desktop app; a test asserts identical output). |
| `js/core/match.js` | 0–100 score (same formula as the desktop app). |
| `js/core/tailor.js` | Per-job CV suggestions and cover-letter drafts, using only facts from the CV. |
| `js/core/insights.js` | Skill-gap ranking, weekly stats, due reminders. Pure functions, tested in Node. |
| `js/data/courses.js`, `js/core/courses.js` | Skill Hub: a curated course catalogue (each entry: provider link, skills, level, cost, credential type, effort) and the ranking that puts courses for the user's skill gaps first, then ones that build on their existing skills. A test checks every entry uses known skills and HTTPS links. |
| `js/data/paths.js`, `js/data/interview.js`, `js/core/learning.js` | Skill Hub learning paths (ordered steps that reference catalogue courses), interview questions per skill, and pure functions for path progress, study streaks, reminders, skill demand and the certificate list. Learning progress is stored on the device with the rest of the user's data. |
| `js/core/license.js`, `js/licensing.js`, `js/config.js` | Optional subscriptions: trial and plan status, UPI link, and the Firestore lookup by email hash (see DEPLOY.md). |
| `js/core/crypto.js` | PBKDF2-SHA-256 (600k iterations) → AES-256-GCM via Web Crypto. |
| `js/db.js` | IndexedDB records `meta`, `state`, `cv`; password lock, re-encryption, wipe; backup files. |
| `js/search.js` | Job providers behind one interface; only `http(s)` links are kept. |
| `js/cv-reader.js` | In-browser PDF (pdf.js, eval disabled) and DOCX (mammoth) text extraction. |
| `sw.js` | Caches the app shell for offline use; never touches API requests. |

### Web job lifecycle

```mermaid
stateDiagram-v2
  [*] --> new: score >= minimum
  [*] --> low_match: score < minimum
  new --> shortlisted: Approve / auto after delay
  new --> dismissed: Dismiss
  low_match --> shortlisted: Approve anyway
  shortlisted --> applied: Mark applied
  applied --> interview: interview date set
  interview --> offer
  applied --> rejected
  interview --> rejected
```

Follow-up reminders are derived, not stored: an `applied` job with no reply after `followUpDays` shows up on the dashboard until it is marked *followed up*.

### Why the web app does not auto-apply

Browsers isolate websites from each other (the same-origin policy), so a page on `github.io` cannot open and fill a LinkedIn form. Auto-applying therefore stays in the desktop app, which drives a real browser locally.

## Built-in web search (`/api/jobs`)

The web app cannot call LinkedIn or Naukri from the browser (CORS), so the Cloudflare Worker
([`worker/jobs.js`](../worker/jobs.js)) fetches their public, signed-out job listings for a title, city and age filter
and returns a cleaned JSON list. Only those three values reach the Worker; the CV, profile and answers never leave the
device, and scoring against the CV happens in the browser. Same-origin requests only, input validated, results cached
for 30 minutes per search, and at most 40 uncached searches a minute per visitor IP, so it stays on the free plan.
If a site refuses the request, the app shows a clear message and the other sources keep working.
