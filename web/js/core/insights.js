// Skill-gap report, weekly dashboard figures and reminders. Pure functions over the job list.
const DAY = 86400000;

// Skills that jobs ask for but the CV lacks, ranked by how many jobs ask for them
export function skillGap(jobs, { minScore = 0 } = {}) {
  const pool = jobs.filter((j) => j.score >= minScore);
  const counts = new Map();
  for (const j of pool) for (const s of j.missing || []) counts.set(s, (counts.get(s) || 0) + 1);
  return [...counts.entries()]
    .map(([skill, count]) => ({ skill, count, share: pool.length ? Math.round((count / pool.length) * 100) : 0 }))
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));
}

// Monday-based week key in local time
export function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

const RESPONDED = new Set(['interview', 'offer', 'rejected_by_employer']);

export function weeklyStats(jobs, { weeks = 8, now = Date.now() } = {}) {
  const start = weekStart(now).getTime() - (weeks - 1) * 7 * DAY;
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: new Date(start + i * 7 * DAY), found: 0, applied: 0, interviews: 0 }));
  const idx = (iso) => { if (!iso) return -1; const i = Math.floor((weekStart(iso).getTime() - start) / (7 * DAY)); return i >= 0 && i < weeks ? i : -1; };
  for (const j of jobs) {
    let i = idx(j.foundAt); if (i >= 0) rows[i].found++;
    i = idx(j.appliedAt); if (i >= 0) rows[i].applied++;
    i = idx(j.interviewAt); if (i >= 0) rows[i].interviews++;
  }
  const applied = jobs.filter((j) => j.appliedAt);
  const responded = applied.filter((j) => RESPONDED.has(j.status) || j.interviewAt);
  return {
    rows,
    totals: {
      found: jobs.length,
      shortlisted: jobs.filter((j) => j.status === 'shortlisted').length,
      applied: applied.length,
      interviews: jobs.filter((j) => j.interviewAt || j.status === 'interview').length,
      offers: jobs.filter((j) => j.status === 'offer').length,
      responseRate: applied.length ? Math.round((responded.length / applied.length) * 100) : 0,
    },
  };
}

export function appliedOn(jobs, day = Date.now()) {
  const d0 = new Date(day); d0.setHours(0, 0, 0, 0);
  const d1 = d0.getTime() + DAY;
  return jobs.filter((j) => j.appliedAt && Date.parse(j.appliedAt) >= d0.getTime() && Date.parse(j.appliedAt) < d1).length;
}

// Reminders that are due now (or within the look-ahead window for interviews)
export function dueReminders(jobs, { now = Date.now(), followUpDays = 7 } = {}) {
  const out = [];
  for (const j of jobs) {
    if (j.status === 'applied' && j.appliedAt && !j.followedUpAt && now - Date.parse(j.appliedAt) >= followUpDays * DAY) {
      out.push({ id: `follow:${j.id}`, jobId: j.id, kind: 'follow_up', at: new Date(Date.parse(j.appliedAt) + followUpDays * DAY).toISOString(),
        text: `Follow up with ${j.company} about ${j.title} (applied ${Math.floor((now - Date.parse(j.appliedAt)) / DAY)} days ago)` });
    }
    if (j.interviewAt) {
      const t = Date.parse(j.interviewAt);
      if (t >= now - DAY / 2 && t - now <= 2 * DAY) {
        out.push({ id: `interview:${j.id}:${j.interviewAt}`, jobId: j.id, kind: 'interview', at: j.interviewAt, text: `Interview with ${j.company} for ${j.title}` });
      }
    }
    if (j.remindAt && Date.parse(j.remindAt) <= now && !j.reminderDone) {
      out.push({ id: `custom:${j.id}:${j.remindAt}`, jobId: j.id, kind: 'custom', at: j.remindAt, text: j.reminderNote || `Reminder: ${j.title} at ${j.company}` });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
