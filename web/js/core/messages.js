// Ready-to-send messages, offer comparison, no-reply detection and the application answer bank.
// Pure functions built only from the user's own data (nothing is invented about them).

const DAY = 86400000;
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

export const MESSAGE_KINDS = {
  followUp: 'Follow-up after applying',
  thankYou: 'Thank-you after the interview',
  referral: 'Referral request (LinkedIn)',
  withdraw: 'Withdraw application',
  recruiter: 'Message to a recruiter (LinkedIn or Naukri)',
  negotiate: 'Salary negotiation reply',
  accept: 'Accept the offer',
};

// kind: one of MESSAGE_KINDS. contact: optional name of the recruiter or employee.
export function draftMessage(kind, job, profile = {}, { contact = '' } = {}) {
  const me = profile.name || '';
  const hi = contact.trim() ? `Hi ${first(contact)},` : 'Hello,';
  const role = `${job.title || 'the role'}${job.company ? ` at ${job.company}` : ''}`;
  const skills = (job.matched || []).slice(0, 3).join(', ');
  const sign = me ? `\n\nRegards,\n${me}${profile.phone ? `\n${profile.phone}` : ''}` : '\n\nRegards';
  switch (kind) {
    case 'followUp': return {
      subject: `Following up on my application: ${job.title || 'application'}`,
      body: `${hi}\n\nI applied for the ${role}${job.appliedAt ? ` on ${new Date(job.appliedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''} and wanted to check on the status. I am still very interested in the role${skills ? `, and my experience with ${skills} matches what the team needs` : ''}.\n\nPlease let me know if you need anything else from me.${sign}`,
    };
    case 'thankYou': return {
      subject: `Thank you: ${job.title || 'interview'} interview`,
      body: `${hi}\n\nThank you for your time today and for telling me more about the ${role}. I enjoyed the conversation and I am even more interested in joining the team.${skills ? ` I am confident my experience with ${skills} will help from the first weeks.` : ''}\n\nI look forward to hearing about the next steps.${sign}`,
    };
    case 'referral': return {
      subject: `Referral request: ${job.title || 'role'}`,
      body: `${hi} I hope you are well. I saw the ${role} opening and I think I am a strong fit${skills ? ` (${skills})` : ''}${profile.totalYears ? ` with ${profile.totalYears} years of experience` : ''}. Would you be open to referring me? I can send my CV and the job link. Thank you!${me ? `\n${me}` : ''}`,
    };
    case 'withdraw': return {
      subject: `Withdrawing my application: ${job.title || 'application'}`,
      body: `${hi}\n\nThank you for considering me for the ${role}. I would like to withdraw my application, as I have accepted another opportunity. I appreciate your time and hope our paths cross again.${sign}`,
    };
    case 'recruiter': return {
      subject: `${job.title || 'Role'}${job.company ? ` at ${job.company}` : ''}: interested`,
      body: `${hi} I came across the ${role} and would like to be considered.${profile.totalYears ? ` I have ${profile.totalYears} years of experience` : ''}${skills ? `${profile.totalYears ? ' with' : ' I work with'} ${skills}` : ''}. Could we have a quick call this week? I can share my CV right away.${me ? `\n\nThanks,\n${me}` : '\n\nThanks'}`,
    };
    case 'negotiate': return {
      subject: `Offer for ${job.title || 'the role'}: compensation`,
      body: `${hi}\n\nThank you for the offer for the ${role}. I am excited about the role and the team.\n\nBased on my experience${skills ? ` with ${skills}` : ''} and the scope of the role, I was hoping for a fixed pay closer to [your number]. Is there flexibility on the fixed component, or on a joining bonus?\n\nI am keen to make this work and can confirm quickly once we agree.${sign}`,
    };
    case 'accept': return {
      subject: `Offer acceptance: ${job.title || 'role'}`,
      body: `${hi}\n\nThank you for the offer for the ${role}. I am happy to accept it${job.offer?.joinBy ? ` and will join on ${new Date(job.offer.joinBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. Please let me know the next steps and the documents you need.\n\nLooking forward to working with the team.${sign}`,
    };
    default: throw new Error('Unknown message type');
  }
}

export function mailtoLink(to, { subject, body }) {
  const addr = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(String(to || '').trim()) ? String(to).trim() : '';
  return `mailto:${encodeURIComponent(addr).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// ---------- Offers ----------
export const OFFER_FIELDS = [
  ['fixed', 'Fixed pay (₹ per year)', 'number'],
  ['variable', 'Variable / bonus (₹ per year)', 'number'],
  ['joiningBonus', 'Joining bonus (₹, one time)', 'number'],
  ['joinBy', 'Joining date', 'date'],
  ['officeDays', 'Office days a week', 'number'],
  ['deadline', 'Reply by', 'date'],
];

const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : 0);
export const offerTotal = (o = {}) => num(o.fixed) + num(o.variable);
export const firstYear = (o = {}) => offerTotal(o) + num(o.joiningBonus);
export const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const lakh = (n) => `${(n / 100000).toFixed(n % 100000 ? 2 : 0)} LPA`;

export function compareOffers(jobs, currentCtc = 0) {
  const offers = jobs.filter((j) => j.status === 'offer' && j.offer && offerTotal(j.offer) > 0)
    .map((j) => ({ job: j, total: offerTotal(j.offer), firstYear: firstYear(j.offer), hike: currentCtc > 0 ? Math.round(((offerTotal(j.offer) - currentCtc) / currentCtc) * 100) : null }))
    .sort((a, b) => b.total - a.total);
  return offers.map((o, i) => ({ ...o, best: i === 0 && offers.length > 1 }));
}

export function sanitizeOffer(o = {}) {
  const out = {};
  for (const [k, , type] of OFFER_FIELDS) {
    const v = o[k];
    if (v === undefined || v === null || v === '') continue;
    if (type === 'number') { const n = Number(v); if (Number.isFinite(n) && n >= 0 && n <= 1e10) out[k] = k === 'officeDays' ? Math.min(7, Math.round(n)) : Math.round(n); }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) out[k] = String(v);
  }
  if (o.notes) out.notes = String(o.notes).slice(0, 1000);
  return out;
}

// ---------- Applications with no reply ----------
export function noReply(job, days = 21, now = Date.now()) {
  if (job.status !== 'applied' || !job.appliedAt) return 0;
  const d = Math.floor((now - Date.parse(job.appliedAt)) / DAY);
  return d >= days ? d : 0;
}

// ---------- Application answer bank ----------
export const ANSWER_FIELDS = [
  ['currentCtc', 'Current CTC (₹ per year)', 'number'],
  ['expectedCtc', 'Expected CTC (₹ per year)', 'number'],
  ['earliestJoin', 'Earliest joining (e.g. 30 days, or a date)', 'text'],
  ['relocate', 'Open to relocation?', 'text'],
  ['linkedin', 'LinkedIn profile link', 'url'],
  ['portfolio', 'GitHub or portfolio link', 'url'],
  ['whyChange', 'Why are you looking for a change?', 'textarea'],
  ['strengths', 'Your key strengths (2 or 3 lines)', 'textarea'],
];

export function answerBankText(a = {}) {
  return ANSWER_FIELDS.filter(([k]) => a[k] !== undefined && a[k] !== null && String(a[k]).trim() !== '')
    .map(([k, label, type]) => `${label.replace(/ \(.*\)$/, '')}: ${type === 'number' ? `${inr(Number(a[k]))} (${lakh(Number(a[k]))})` : String(a[k]).trim()}`).join('\n');
}
