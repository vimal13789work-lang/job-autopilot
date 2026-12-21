'use strict';
// Every external input (UI, files) is validated here. Anything outside the schema is rejected.
const { z } = require('zod');

const shortText = (max = 120) => z.string().trim().max(max);

const Settings = z.object({
  locations: z.array(shortText(80).min(2)).min(1).max(20),
  keywords: z.array(shortText(80).min(2)).max(15),
  datePosted: z.enum(['day', 'week', 'month']),
  approveMode: z.enum(['manual', 'auto']),
  autoApproveDelaySec: z.number().int().min(10).max(7 * 24 * 3600),
  dailyLimit: z.number().int().min(1).max(50),
  minScore: z.number().int().min(0).max(100),
  autoApplyMinScore: z.number().int().min(0).max(100),
  searchIntervalMin: z.number().int().min(30).max(24 * 60),
  applyGapSec: z.object({ min: z.number().int().min(30).max(3600), max: z.number().int().min(30).max(7200) })
    .refine((g) => g.max >= g.min, 'max must be >= min'),
  maxResultsPerSearch: z.number().int().min(5).max(50),
  headless: z.boolean(),
  paused: z.boolean(),
  portals: z.object({
    linkedin: z.object({ enabled: z.boolean(), easyApplyOnly: z.boolean() }),
    naukri: z.object({ enabled: z.boolean() }),
  }),
}).strict();

// Answers to standard form questions. Empty means "ask me" (the job moves to needs_attention).
const Answers = z.object({
  phone: shortText(20).regex(/^[+\d][\d\s-]{6,19}$|^$/, 'invalid phone number'),
  city: shortText(60),
  totalYears: z.number().min(0).max(60).nullable(),
  noticePeriodDays: z.number().int().min(0).max(365).nullable(),
  currentCtcLakh: z.number().min(0).max(1000).nullable(),
  expectedCtcLakh: z.number().min(0).max(1000).nullable(),
  authorizedToWork: z.enum(['', 'Yes', 'No']),
  needSponsorship: z.enum(['', 'Yes', 'No']),
  willingToRelocate: z.enum(['', 'Yes', 'No']),
  comfortableOnsite: z.enum(['', 'Yes', 'No']),
  hasBachelors: z.enum(['', 'Yes', 'No']),
  skillYears: z.record(shortText(60), z.number().min(0).max(60)).default({}),
  custom: z.array(z.object({ question: shortText(300).min(3), answer: shortText(300).min(1) })).max(300).default([]),
}).strict();

const JobId = z.string().regex(/^[a-z]+:\d{1,20}$/);

module.exports = { Settings, Answers, JobId };
