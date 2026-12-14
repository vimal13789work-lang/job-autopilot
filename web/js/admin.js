// Admin page (#admin). Loaded only when an admin opens it; there is no link to it anywhere in the app.
// Hiding the page is not the protection: every read and write is checked by the Firestore rules,
// which allow only the owner and the admins they add (with a verified email).
import { CONFIG } from './config.js';
import * as A from './admin-api.js';
import { PLANS, SOURCES, LIFETIME_END, planLabel, sourceLabel, planForDays, summarize, usedUtr, usedCoupon, couponState, isUpiId } from './core/admin.js';

let tab = 'overview';
let data = null; // { grants, payments, admins, loadedAt }
let prefill = '';
let loadError = '';
let poller = null;
let seenPending = null; // ids of pending requests already shown

export function renderAdmin(root, ui) {
  const { h } = ui;
  const draw = () => root.replaceChildren(...[view()].flat(Infinity).filter(Boolean));
  // Show the error but keep what was typed; redraw only if the session ended
  const fail = (e) => { ui.toast(e.message); if (!A.currentAdmin() && data) { data = null; draw(); } };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; } };

  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
  const day = (iso) => (!iso ? '–' : iso === LIFETIME_END ? 'Lifetime' : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }));
  const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
  const kv = (k, v) => v && h('div', { class: 'kv' }, h('span', { class: 'muted' }, `${k}: `), v);

  async function load() {
    const [grants, payments, admins, coupons, announcement] = await Promise.all([A.listGrants(), A.listPayments(), A.listAdmins(), A.listCoupons(), A.getAnnouncement()]);
    data = { grants, payments, admins, coupons, announcement, loadedAt: new Date().toISOString() };
    alertNew(payments, false);
  }

  // New requests while the admin page is open: badge in the tab title, a message and a notification
  function alertNew(payments, announce) {
    const ids = payments.filter((p) => p.status === 'pending').map((p) => p.id);
    const fresh = seenPending ? ids.filter((id) => !seenPending.has(id)) : [];
    seenPending = new Set(ids);
    document.title = ids.length ? `(${ids.length}) Admin · Job Autopilot` : 'Admin · Job Autopilot';
    if (!announce || !fresh.length) return;
    const text = `${fresh.length} new plan request${fresh.length === 1 ? '' : 's'} to check`;
    ui.toast(text);
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Job Autopilot admin', { body: text, tag: 'admin-requests' }); } catch { /* not supported */ }
  }

  // Check for new requests every minute while this page is open and visible
  clearInterval(poller);
  poller = setInterval(async () => {
    if (!root.isConnected) { clearInterval(poller); document.title = 'Job Autopilot'; return; }
    const me = A.currentAdmin();
    if (!data || !me?.verified || document.visibilityState !== 'visible') return;
    try {
      const payments = await A.listPayments();
      const before = data.payments.filter((p) => p.status === 'pending').length;
      data.payments = payments;
      alertNew(payments, true);
      if (payments.filter((p) => p.status === 'pending').length !== before && ['overview', 'requests'].includes(tab)) draw();
    } catch { /* offline or signed out: try again next minute */ }
  }, 60000);

  function view() {
    if (!CONFIG.licensingEnabled || !CONFIG.firebaseProjectId || !CONFIG.firebaseApiKey) {
      return [h('h2', {}, 'Admin'), h('div', { class: 'card' }, 'Firebase is not set up for this site yet. See docs/DEPLOY.md.')];
    }
    const me = A.currentAdmin();
    if (!me) return signInView();
    if (!me.verified) return verifyView(me);
    if (loadError) {
      return [h('h2', {}, 'Admin'), h('div', { class: 'card banner bad' }, h('p', {}, loadError),
        h('div', { class: 'row wrap' },
          h('button', { onclick: () => { loadError = ''; draw(); } }, 'Try again'),
          h('button', { class: 'ghost', onclick: () => { A.signOut(); loadError = ''; draw(); } }, 'Sign out')))];
    }
    if (!data) {
      // Mark this device as an admin's only after the admin data loaded (the rules allowed it)
      load().then(() => { ui.markAdmin?.(me.email); draw(); }, (e) => { loadError = e.message; ui.toast(e.message); draw(); });
      return [h('h2', {}, 'Admin'), h('div', { class: 'card muted' }, 'Loading…')];
    }
    const pending = data.payments.filter((p) => p.status === 'pending');
    const tabs = [['overview', 'Overview'], ['requests', `Requests${pending.length ? ` (${pending.length})` : ''}`], ['give', 'Give plan'], ['customers', 'Customers'], ['history', 'History'], ['coupons', 'Coupons'], ['announce', 'Announce'], ['admins', 'Admins']];
    return [
      h('div', { class: 'bar' }, h('h2', {}, 'Admin'),
        h('div', { class: 'row' },
          h('button', { class: 'ghost sm', onclick: (e) => busy(e.target, async () => { await load(); draw(); ui.toast('Refreshed'); }) }, 'Refresh'),
          h('button', { class: 'ghost sm', onclick: () => { A.signOut(); data = null; draw(); } }, 'Sign out'),
          h('button', { class: 'ghost sm', title: 'Remove the Admin tab from this device (you can still open #admin)', onclick: () => { A.signOut(); data = null; ui.forgetAdmin?.(); draw(); } }, 'Not my device'))),
      h('p', { class: 'muted small' }, `Signed in as ${me.email}${A.isOwnerEmail(me.email) ? ' (owner)' : ''}`),
      h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, label))),
      { overview, requests, give, customers, history, coupons, announce, admins }[tab](pending),
    ];
  }

  function signInView() {
    const email = h('input', { type: 'email', autocomplete: 'username', placeholder: 'Admin email', 'aria-label': 'Admin email' });
    const pwd = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password', 'aria-label': 'Admin password' });
    const go = h('button', { type: 'submit' }, 'Sign in');
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); busy(go, async () => { await A.signIn(email.value, pwd.value); pwd.value = ''; data = null; tab = 'overview'; loadError = ''; draw(); }); } }, email, pwd,
      h('div', { class: 'row wrap' }, go, h('button', { type: 'button', class: 'ghost sm', onclick: (e) => busy(e.target, async () => { await A.sendPasswordReset(email.value); ui.toast('If this is an admin account, a reset email is on its way.'); }) }, 'Forgot password')));
    return [h('h2', {}, 'Admin'), h('div', { class: 'card' }, h('h3', {}, 'Sign in'), h('p', { class: 'muted small' }, 'For the site owner and admins only.'), form)];
  }

  function verifyView(me) {
    return [h('h2', {}, 'Admin'), h('div', { class: 'card' }, h('h3', {}, 'Verify your email'),
      h('p', {}, `For security, ${me.email} must be verified before it can manage subscriptions.`),
      h('div', { class: 'row wrap' },
        h('button', { onclick: (e) => busy(e.target, async () => { await A.sendVerification(); ui.toast('Verification email sent. Open the link, then sign in again.'); }) }, 'Send verification email'),
        h('button', { class: 'ghost', onclick: () => { A.signOut(); draw(); } }, 'Sign in again')))];
  }

  function overview(pending) {
    const { stats } = summarize(data.grants);
    const stat = (label, value, sub) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(value)), h('div', { class: 'stat-l' }, label), sub && h('div', { class: 'stat-s' }, sub));
    return [
      h('div', { class: 'stats' },
        stat('Active subscribers', stats.active, stats.activeFree ? `${stats.activeFree} free` : null),
        stat('Payment requests', pending.length, pending.length ? 'Waiting for you' : 'None waiting'),
        stat('Earned this month', rupees(stats.revenueThisMonth)),
        stat('Earned in total', rupees(stats.revenue)),
        stat('Ending in 5 days', stats.expiringSoon),
        stat('Customers', stats.customers)),
      h('p', { class: 'muted small' }, `Updated ${when(data.loadedAt)}. New requests are checked every minute while this page is open.`),
      'Notification' in window && Notification.permission !== 'granted' && h('button', { class: 'ghost sm', onclick: async () => {
        const r = await Notification.requestPermission(); ui.toast(r === 'granted' ? 'You will get a notification for new requests while this page is open' : 'Notifications are blocked in this browser'); draw();
      } }, 'Notify me about new requests'),
      h('p', { class: 'muted small' }, 'Email alerts for new requests are sent by the site itself once Cloudflare Email Routing is set up (docs/DEPLOY.md).'),
    ];
  }

  function requests(pending) {
    const handled = data.payments.filter((p) => p.status !== 'pending').slice(0, 30);
    return [
      h('div', { class: 'card' }, h('h3', {}, 'Waiting for approval'),
        h('p', { class: 'muted small' }, 'Before approving, find the transaction ID (UTR) and amount in your bank or UPI app.'),
        pending.length ? pending.map(requestCard) : h('p', { class: 'muted' }, 'No requests waiting.')),
      handled.length && h('div', { class: 'card' }, h('h3', {}, 'Handled'),
        handled.map((p) => h('div', { class: 'admin-row' }, h('b', {}, p.email), h('span', { class: `chip ${p.status === 'approved' ? 'ok' : 'bad'}` }, p.status),
          h('div', { class: 'muted small' }, `${p.coupon ? `Coupon ${p.coupon}` : `${rupees(p.amount)} · UTR ${p.utr}`} · ${when(p.handledAt)}${p.handledBy ? ` by ${p.handledBy}` : ''}`)))),
    ];
  }

  function requestCard(p) {
    const coupon = p.coupon ? data.coupons.find((c) => c.id === p.coupon) : null;
    const cState = p.coupon ? couponState(coupon) : null;
    const plan = h('select', { 'aria-label': 'Plan to give' }, PLANS.map((x) => h('option', { value: x.code, selected: x.code === (coupon?.plan || planForDays(p.days)) }, x.label)));
    const dup = p.utr ? usedUtr(data.grants, p.utr) : usedCoupon(data.grants, p.email, p.coupon);
    return h('div', { class: 'admin-req' },
      h('div', { class: 'bar' }, h('b', {}, p.email), h('span', { class: 'tag' }, p.coupon ? 'Coupon' : rupees(p.amount))),
      kv('UTR', p.utr), kv('Paid from', p.payerUpi),
      p.coupon && kv('Coupon', `${p.coupon} (${cState}${coupon ? `, ${coupon.uses || 0}/${coupon.maxUses} used, gives ${planLabel(coupon.plan)}` : ''})`),
      kv('Received', when(p.createdAt)), !p.coupon && kv('Asked for', `${p.days} days`),
      dup && h('div', { class: 'banner bad small' }, p.utr ? 'This transaction ID was already used for an earlier plan. Check before approving.' : 'This email has already used this coupon.'),
      cState && cState !== 'valid' && h('div', { class: 'banner bad small' }, `This coupon is ${cState} now.`),
      h('div', { class: 'row wrap' }, plan,
        h('button', { onclick: (e) => busy(e.target, async () => {
          const r = await A.grant(p.coupon
            ? { email: p.email, plan: plan.value, source: 'coupon', amount: 0, coupon: p.coupon, paymentId: p.id }
            : { email: p.email, plan: plan.value, source: 'upi', amount: p.amount, payerUpi: p.payerUpi || '', utr: p.utr, paymentId: p.id });
          ui.toast(`Approved. ${r.email} is active until ${day(r.expiresAt)}.`); await load(); draw();
        }) }, 'Approve'),
        h('button', { class: 'ghost', onclick: (e) => { if (!ui.confirmAction(`Reject the request from ${p.email}?`)) return; busy(e.target, async () => { await A.rejectPayment(p.id); ui.toast('Rejected'); await load(); draw(); }); } }, 'Reject')));
  }

  function give() {
    const email = h('input', { type: 'email', placeholder: 'Customer email', 'aria-label': 'Customer email', value: prefill });
    prefill = '';
    const plan = h('select', { 'aria-label': 'Plan' }, PLANS.map((x) => h('option', { value: x.code }, x.label)));
    const source = h('select', { 'aria-label': 'Payment type' }, SOURCES.map((x) => h('option', { value: x.code }, x.label)));
    const amount = h('input', { type: 'number', min: '0', step: '1', inputmode: 'numeric', 'aria-label': 'Amount received (₹)', placeholder: 'Amount received (₹)' });
    const upi = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Paid from UPI ID (optional)', 'aria-label': 'Payer UPI ID' });
    const utr = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Transaction ID / reference (optional)', 'aria-label': 'Transaction reference' });
    const note = h('input', { type: 'text', maxlength: '200', placeholder: 'Note (optional)', 'aria-label': 'Note' });
    const status = h('div', { class: 'note' });
    const suggest = () => {
      const months = PLANS.find((x) => x.code === plan.value)?.months;
      amount.value = source.value === 'free' ? '0' : months ? String(CONFIG.priceInr * months) : '';
      upi.disabled = source.value !== 'upi';
    };
    plan.addEventListener('change', suggest); source.addEventListener('change', suggest); suggest();
    const check = async () => { const l = await A.getLicense(email.value); status.textContent = l ? `Current plan: ${planLabel(l.plan) || l.plan}, ${l.expiresAt === LIFETIME_END ? 'lifetime' : `until ${day(l.expiresAt)}`}.` : 'No plan on this email.'; };
    return h('div', { class: 'card' }, h('h3', {}, 'Give or extend a plan'),
      h('p', { class: 'muted small' }, 'For payments that came another way, or free access for family and friends. Time is added on top of an active plan.'),
      email, h('div', { class: 'grid2' }, plan, source), h('div', { class: 'grid2' }, amount, upi), utr, note,
      h('div', { class: 'row wrap' },
        h('button', { onclick: (e) => busy(e.target, async () => {
          if (upi.value && source.value === 'upi' && !isUpiId(upi.value)) throw new Error('That UPI ID does not look right (example: name@okaxis).');
          const amt = Number(amount.value || 0);
          if (!Number.isInteger(amt) || amt < 0) throw new Error('Amount must be a whole number of rupees.');
          const r = await A.grant({ email: email.value, plan: plan.value, source: source.value, amount: source.value === 'free' ? 0 : amt, payerUpi: source.value === 'upi' ? upi.value.toLowerCase() : '', utr: utr.value, note: note.value });
          ui.toast(`Done. ${r.email} is active ${r.expiresAt === LIFETIME_END ? 'for life' : `until ${day(r.expiresAt)}`}.`); await load(); prefill = ''; draw();
        }) }, 'Give plan'),
        h('button', { class: 'ghost', onclick: (e) => busy(e.target, check) }, 'Check'),
        h('button', { class: 'ghost', onclick: (e) => busy(e.target, async () => {
          const row = summarize(data.grants).rows.find((r) => r.email === email.value.trim().toLowerCase());
          if (row?.plan === 'paused') {
            const r = await A.resumePlan(row.email, row.pausedDays, row.lastPlan);
            ui.toast(`Resumed. Active until ${day(r.expiresAt)}.`);
          } else {
            if (!ui.confirmAction(`Pause the plan for ${email.value}? The days left are kept and given back when you resume.`)) return;
            const r = await A.pausePlan(email.value);
            ui.toast(`Paused with ${r.pausedDays} days kept.`);
          }
          await load(); draw();
        }) }, 'Pause / resume'),
        h('button', { class: 'ghost danger', onclick: (e) => { if (!ui.confirmAction(`End the plan for ${email.value}? They will lose access to search.`)) return; busy(e.target, async () => { await A.revoke(email.value); ui.toast('Plan ended'); await load(); draw(); }); } }, 'End plan')),
      status);
  }

  function customers() {
    const { rows } = summarize(data.grants);
    const q = h('input', { type: 'search', placeholder: 'Search email or UPI ID', 'aria-label': 'Search customers' });
    const list = h('div', {});
    const fill = () => {
      const s = q.value.trim().toLowerCase();
      const shown = rows.filter((r) => !s || r.email.includes(s) || (r.payerUpi || '').includes(s));
      list.replaceChildren(...(shown.length ? shown.map((r) => h('div', { class: 'admin-row' },
        h('div', { class: 'bar' }, h('b', {}, r.email), h('span', { class: `chip ${r.active ? 'ok' : 'bad'}` }, r.active ? 'Active' : { revoked: 'Ended', paused: 'Paused' }[r.plan] || 'Expired')),
        h('div', { class: 'small' }, r.plan === 'paused' ? `Paused · ${r.pausedDays} days kept` : `${planLabel(r.plan)} · ${sourceLabel(r.source)} · ${r.plan === 'revoked' ? '' : r.expiresAt === LIFETIME_END ? 'never ends' : `${r.active ? 'until' : 'ended'} ${day(r.expiresAt)}`}`),
        h('div', { class: 'muted small' }, `Paid in total ${rupees(r.totalPaid)}${r.lastPaidAt ? ` · last ${rupees(r.lastAmount)} on ${when(r.lastPaidAt)}` : ''}${r.payerUpi ? ` · UPI ${r.payerUpi}` : ''} · customer since ${day(r.firstAt)}`),
        h('button', { class: 'ghost sm', onclick: () => { prefill = r.email; tab = 'give'; draw(); } }, 'Extend or end'))) : [h('p', { class: 'muted' }, s ? 'No match.' : 'No customers yet.')]));
    };
    q.addEventListener('input', fill); fill();
    return h('div', { class: 'card' }, h('h3', {}, `Customers (${rows.length})`), q, list);
  }

  function history() {
    const csv = () => {
      const cols = ['grantedAt', 'email', 'plan', 'source', 'amount', 'payerUpi', 'utr', 'expiresAt', 'grantedBy', 'note'];
      const cell = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : `"${s.replace(/"/g, '""')}"`; };
      const text = [cols.join(','), ...data.grants.map((g) => cols.map((c) => cell(g[c])).join(','))].join('\n');
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
      const a = h('a', { href: url, download: `job-autopilot-subscriptions-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'All plan changes'), h('button', { class: 'ghost sm', onclick: csv }, 'Download CSV')),
      h('p', { class: 'muted small' }, 'Every plan given, extended or ended, newest first. Records cannot be edited or deleted.'),
      data.grants.length ? data.grants.map((g) => h('div', { class: 'admin-row' },
        h('div', { class: 'bar' }, h('b', {}, g.email), h('span', { class: 'tag' }, g.amount ? rupees(g.amount) : g.plan === 'revoked' ? 'Ended' : 'Free')),
        h('div', { class: 'small' }, `${when(g.grantedAt)} · ${planLabel(g.plan)} · ${sourceLabel(g.source)}${g.plan !== 'revoked' ? ` · until ${day(g.expiresAt)}` : ''}`),
        h('div', { class: 'muted small' }, [g.payerUpi && `UPI ${g.payerUpi}`, g.utr && `Ref ${g.utr}`, g.grantedBy && `by ${g.grantedBy}`, g.note].filter(Boolean).join(' · ')))) : h('p', { class: 'muted' }, 'Nothing yet.'));
  }

  function coupons() {
    const code = h('input', { type: 'text', maxlength: '20', placeholder: 'Code, e.g. FRIENDS3M', 'aria-label': 'Coupon code' });
    const plan = h('select', { 'aria-label': 'Coupon gives' }, PLANS.map((x) => h('option', { value: x.code }, x.label)));
    const uses = h('input', { type: 'number', min: '1', max: '10000', value: '10', 'aria-label': 'How many people can use it' });
    const valid = h('input', { type: 'number', min: '1', max: '3660', value: '30', 'aria-label': 'Valid for days' });
    const note = h('input', { type: 'text', maxlength: '200', placeholder: 'Note (optional)', 'aria-label': 'Coupon note' });
    return h('div', { class: 'card' }, h('h3', {}, 'Coupon codes'),
      h('p', { class: 'muted small' }, 'A coupon gives a free plan. The customer enters it on the Plan page; it arrives under Requests for you to approve, and the rules refuse codes that are off, expired or used up.'),
      data.coupons.length ? data.coupons.map((c) => {
        const st = couponState(c);
        return h('div', { class: 'admin-row' },
          h('div', { class: 'bar' }, h('b', {}, c.id), h('span', { class: `chip ${st === 'valid' ? 'ok' : 'bad'}` }, st)),
          h('div', { class: 'small' }, `Gives ${planLabel(c.plan)} · used ${c.uses || 0} of ${c.maxUses} · valid until ${day(c.expiresAt)}${c.note ? ` · ${c.note}` : ''}`),
          h('div', { class: 'row wrap' },
            h('button', { class: 'ghost sm', onclick: (e) => busy(e.target, async () => { await A.setCouponActive(c.id, !c.active); await load(); draw(); }) }, c.active ? 'Turn off' : 'Turn on'),
            h('button', { class: 'ghost sm danger', onclick: (e) => { if (!ui.confirmAction(`Delete coupon ${c.id}?`)) return; busy(e.target, async () => { await A.deleteCoupon(c.id); await load(); draw(); }); } }, 'Delete')));
      }) : h('p', { class: 'muted' }, 'No coupons yet.'),
      h('h3', { class: 'hub-h' }, 'New coupon'), code, h('div', { class: 'grid2' }, plan, uses), h('label', { class: 'small' }, 'Valid for (days) ', valid), note,
      h('button', { onclick: (e) => busy(e.target, async () => { const c = await A.createCoupon({ code: code.value, plan: plan.value, maxUses: uses.value, validDays: valid.value, note: note.value }); ui.toast(`Coupon ${c} created`); await load(); draw(); }) }, 'Create coupon'));
  }

  function announce() {
    const a = data.announcement || {};
    const text = h('textarea', { maxlength: '280', rows: '3', placeholder: 'e.g. New: Skill Hub learning paths are live!', 'aria-label': 'Announcement text' });
    text.value = a.text || '';
    const level = h('select', { 'aria-label': 'Announcement style' }, [['info', 'Information'], ['warning', 'Important']].map(([v, l]) => h('option', { value: v, selected: a.level === v }, l)));
    const save = (active) => (e) => busy(e.target, async () => { await A.setAnnouncement({ text: text.value, level: level.value, active }); ui.toast(active ? 'Announcement is live for all users' : 'Announcement hidden'); await load(); draw(); });
    return h('div', { class: 'card' }, h('h3', {}, 'Announcement for all users'),
      h('p', { class: 'muted small' }, 'Shown as a banner on the Home page of every user (they can close it). Plain text only, up to 280 characters.'),
      h('p', { class: 'small' }, a.active ? `Live now (since ${when(a.updatedAt)}).` : 'Nothing is shown right now.'),
      text, level,
      h('div', { class: 'row wrap' }, h('button', { onclick: save(true) }, 'Publish'), a.active && h('button', { class: 'ghost', onclick: save(false) }, 'Hide')));
  }

  function admins() {
    const me = A.currentAdmin();
    const owner = A.isOwnerEmail(me.email);
    const email = h('input', { type: 'email', placeholder: 'New admin email', 'aria-label': 'New admin email' });
    return h('div', { class: 'card' }, h('h3', {}, 'Admins'),
      h('div', { class: 'admin-row' }, h('b', {}, CONFIG.ownerEmail), h('span', { class: 'chip ok' }, 'Owner')),
      data.admins.map((a) => h('div', { class: 'admin-row bar' }, h('span', {}, a.id),
        owner && h('button', { class: 'ghost sm danger', onclick: (e) => { if (!ui.confirmAction(`Remove ${a.id} as admin?`)) return; busy(e.target, async () => { await A.removeAdmin(a.id); await load(); draw(); }); } }, 'Remove'))),
      owner ? [
        h('div', { class: 'row' }, email, h('button', { onclick: (e) => busy(e.target, async () => { await A.addAdmin(email.value); ui.toast('Admin added'); await load(); draw(); }) }, 'Add')),
        h('p', { class: 'muted small' }, 'Then create their login in the Firebase console (Authentication → Users → Add user) and tell them to use "Forgot password" on this page to set their own password and verify their email. Admins can see every customer and give plans; only the owner can add or remove admins.'),
      ] : h('p', { class: 'muted small' }, 'Only the owner can add or remove admins.'));
  }

  draw();
}
