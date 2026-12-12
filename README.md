<div align="center">

# Job Autopilot

**Your CV in, matching jobs out, applications sent on your terms.**

A local, privacy-first job search assistant that reads your CV, finds matching openings in the cities you choose, asks for your approval (or auto-approves after a delay you set), and applies through LinkedIn Easy Apply within a daily limit.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=nodedotjs&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Runs locally](https://img.shields.io/badge/runs-100%25%20locally-6f42c1)
![Tests](https://img.shields.io/badge/tests-passing-brightgreen)
![Portal](https://img.shields.io/badge/portal-LinkedIn%20Easy%20Apply-0A66C2?logo=linkedin&logoColor=white)

<img src="docs/images/approvals.png" alt="Approvals board with matched jobs and their scores" width="860">

</div>

---

## Contents

- [Why Job Autopilot](#why-job-autopilot)
- [Features](#features)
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
| **Pluggable portals** | Each portal is one file behind a common interface, so Naukri and others can be added without touching the rest. |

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

**Requirements:** [Node.js](https://nodejs.org) 20 or newer and Google Chrome (recommended; a bundled Chromium is used otherwise). Works on Windows, macOS and Linux.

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
├── public/               # board UI (HTML, CSS, vanilla JS)
├── test/                 # mock LinkedIn + test suite
└── docs/                 # architecture, security, screenshots
```

## Testing

```bash
npm test
```

The suite runs the complete workflow against a **mock LinkedIn** (search, sign-in, multi-step Easy Apply, pausing on an unknown question, resuming after an answer, external jobs, daily limit and auto-approve timing) and verifies the security controls (token, CSRF, Host header, validation and spoofed uploads).

## Roadmap

- [x] CV parsing for any field (PDF, DOCX, TXT)
- [x] Multi-city search with match scoring
- [x] Manual and auto approval with configurable delay
- [x] Daily limit and randomised pacing
- [x] LinkedIn Easy Apply
- [x] Application history and activity log
- [ ] Naukri.com support
- [ ] Approve from your phone (home Wi-Fi or Telegram/email notifications)
- [ ] Export application history to CSV
- [ ] Indeed and other portals

## FAQ

<details>
<summary><b>Does my CV get uploaded to GitHub or a server?</b></summary>

No. Only the source code is on GitHub. Your CV, answers and LinkedIn session stay in `~/.job-autopilot/` on your computer.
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
