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
    LI --> BR["Browser manager<br/>src/browser.js (mutex)"]
    ENG --> ST[("store.json<br/>0600")]
    CV --> UP[("uploads/<br/>CV file 0600")]
    BR --> PROF[("browser-profile/<br/>portal session")]
  end
  LI -- "public job listings<br/>(no login)" --> LIPUB["linkedin.com<br/>guest job API"]
  BR -- "Easy Apply in<br/>user's logged-in browser" --> LIWEB["linkedin.com"]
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

### Search (every `searchIntervalMin`, or "Abhi dhoondho")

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
           paused, portals{linkedin{enabled, easyApplyOnly}}
answers    phone, city, totalYears, noticePeriodDays, currentCtcLakh, expectedCtcLakh,
           authorizedToWork, needSponsorship, willingToRelocate, comfortableOnsite,
           hasBachelors, skillYears{}, custom[{question, answer}]
profile    name, email, phone, totalYears, titles[], skills[], suggestedKeywords[], cvFile
jobs       { "linkedin:<id>": { title, company, location, url, description, score, matched[],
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
