import prisma from './prisma.js';
import { getSettings } from './settings.js';
import { HttpError } from './http.js';

export const AI_TASKS = [
  { key: 'candidate.summary', label: 'Candidate: suggest a profile summary' },
  { key: 'company.job_description', label: 'Company: draft a job description' }
];

// Local mock provider: returns placeholder text. Replace runMock with a real LLM call later.
function runMock(task, input) {
  if (task === 'candidate.summary') {
    return `[Mock AI] Motivated professional${input.headline ? ` (${input.headline})` : ''} with hands-on experience in ${input.skills?.slice(0, 4).join(', ') || 'your key skills'}. Looking for a role where I can grow and add value. Replace this placeholder with your own words.`;
  }
  return `[Mock AI] ${input.title || 'This role'}: we are looking for a team player to join us. Responsibilities, requirements and benefits go here. Replace this placeholder with real details.`;
}

export async function runAi(task, userId, input) {
  const t = await prisma.aiTask.findUnique({ where: { key: task } });
  if (!t || !t.enabled) throw new HttpError(403, 'This AI feature is not available right now');
  const s = await getSettings();
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const used = await prisma.aiUsage.count({ where: { createdAt: { gte: start } } });
  if (used >= s.aiBudget) throw new HttpError(429, 'The monthly AI budget has been reached');
  await prisma.aiUsage.create({ data: { task, userId } });
  return { text: runMock(task, input || {}), label: 'AI-generated (mock provider)' };
}
