# Job Autopilot

Apni CV daalo, ye aapke shehron me CV se milti naukriyan dhoondhega, aapse **Haan/Na** poochhega (ya aapki setting ke hisaab se apne aap approve karega), aur din ki limit ke andar **LinkedIn Easy Apply** se apply kar dega.

Sab kuch **aapke apne computer par** chalta hai. Na koi server, na koi account, na password.

> Version 0.1: LinkedIn. Naukri aur baaki portals agle steps me ([kaise judenge](docs/ARCHITECTURE.md#6-adding-a-portal-naukri-indeed-)).

## Kya kya karta hai

- **Kisi bhi CV se** (PDF, Word, TXT; IT, accounts, sales, HR, engineering, kuch bhi): naam, phone, experience, designation aur skills khud nikaalta hai.
- **Shehar aapke hisaab se**: abhi Delhi, Noida, Greater Noida, Gurugram, Dehradun. Kal Bengaluru chahiye to ek click me jodo.
- **Har job ka match score** (0–100): kaun se skill aapke paas hain, kaun se nahi.
- **Approval**: *Main khud Haan/Na karunga* (default), ya *Auto approve* jisme aap time set karte ho (10 second se 7 din tak) jiske baad job apne aap approve ho jaaye.
- **Din ki limit**: 1 se 50 tak. Do apply ke beech random gap.
- **Form ke sawaal**: phone, experience, notice period, CTC wagaira aapke diye jawab se bharta hai. Koi naya sawaal aaye to **andaaza nahi lagata**, ruk kar aapse poochhta hai, aur aapka jawab yaad rakhta hai.
- **Tracker**: approval, line me, apply ho gaye, jawab chahiye, company site wali jobs, activity log.

## Shuru kaise karein (Windows / Mac / Linux)

1. [Node.js](https://nodejs.org) 20 ya naya install karo.
2. Ye repo download ya clone karo, folder me terminal kholo:
   ```
   npm install
   npm run setup
   npm start
   ```
3. Terminal me ek link aayega (`http://127.0.0.1:4870/?token=...`). Wo browser me khulega. **Ye link kisi ko mat bhejna.**
4. Board par:
   1. **CV** tab: CV upload karo, check karo kya samjha.
   2. **Form ke jawab**: phone, notice period, CTC, Yes/No wale sawaal bharo.
   3. **Settings**: shehar, keywords, approval mode, din ki limit. **Login karo** dabao, jo browser khule usme LinkedIn me login karo, phir **Check** dabao.
   4. Upar **Chalu karo** dabao.

App band karne ke liye terminal me `Ctrl + C`. Dobara `npm start` se wahin se chalega.

## Dost ke liye

Dost apne computer par yahi steps kare, apni CV aur apne LinkedIn se. Kisi ka data kisi aur tak nahi jaata.

## Security

Sirf `127.0.0.1` par chalta hai, har request par secret token, CSRF aur DNS-rebinding se bachav, sakht CSP, har input validate, CV file ke asli bytes check, data files sirf aap padh sakte ho. Password kabhi nahi liya jaata. Poori jaankari: [docs/SECURITY.md](docs/SECURITY.md).

**Account ki suraksha:** job portals par automation unke niyamon ke khilaf ho sakta hai, aur zyada tez chalane par account par rok lag sakti hai. Isliye default manual approval aur 10 apply/din hai. Limit kam hi rakhna.

## Design

Architecture diagram, job ki states, apply ka flow, data model aur naya portal jodne ka tareeka: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Development

```
npm test
```

Tests ek nakli LinkedIn par poora flow chalate hain (search, login, Easy Apply form, anjaan sawaal par rukna, jawab ke baad apply, din ki limit, auto approve) aur security checks (token, CSRF, Host, validation, nakli file).

```
src/
  index.js          start
  server.js         local API + board, security
  engine.js         search -> approval -> apply, limits
  cv.js, skills.js  CV padhna
  match.js          score
  answers.js        form ke jawab
  browser.js        ek browser, ek waqt me ek kaam
  portals/          linkedin.js (+ aage naukri.js ...)
public/             board (HTML/CSS/JS, koi framework nahi)
test/               mock LinkedIn + tests
docs/               ARCHITECTURE.md, SECURITY.md
```

License: MIT
