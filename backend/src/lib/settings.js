import prisma from './prisma.js';

export const DEFAULTS = {
  talentSearch: false,
  cvUnlock: false,
  jobReview: true,
  trials: true,
  adminGrants: true,
  autoCloseJobs: true,
  freeLiveJobs: 1,
  freeSeats: 2,
  aiBudget: 100,
  interviewReminderHours: 24,
  storeUrl: ''
};

export const SETTING_HELP = {
  talentSearch: 'Lets companies search candidates who chose to be searchable. Turn on only after the owner approves the candidate-visibility policy.',
  cvUnlock: 'Lets companies unlock the full profile and CV of searchable candidates who allow it.',
  jobReview: 'When on, every job a company publishes waits for admin approval.',
  trials: 'Master switch for company trials started from the Employers page.',
  adminGrants: 'Lets admins grant a private trial to one company.',
  autoCloseJobs: 'Hides a job from the public list after its closing date.',
  freeLiveJobs: 'Live jobs allowed for a company without a package.',
  freeSeats: 'Team seats allowed for a company without a package.',
  aiBudget: 'Monthly limit of AI requests across the platform.',
  interviewReminderHours: 'Hours before an interview when the reminder is sent.',
  storeUrl: 'Staging store address (managed in Store integration).'
};

export async function getSettings() {
  const rows = await prisma.setting.findMany();
  const out = { ...DEFAULTS };
  for (const r of rows) {
    if (r.key in DEFAULTS) {
      try { out[r.key] = JSON.parse(r.value); } catch { /* keep default */ }
    }
  }
  return out;
}

export async function setSettings(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    const value = JSON.stringify(v);
    await prisma.setting.upsert({ where: { key: k }, update: { value }, create: { key: k, value } });
  }
}
