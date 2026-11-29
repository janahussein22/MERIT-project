import prisma from './prisma.js';
import { unjson } from './http.js';

export async function gradeAttempt(attempt) {
  const qs = await prisma.assessmentQuestion.findMany({ where: { assessmentId: attempt.assessmentId } });
  const answers = unjson(attempt.answers, {});
  let total = 0, got = 0;
  for (const q of qs) {
    total += q.points;
    if (Number(answers[q.id]) === q.correctIndex) got += q.points;
  }
  return total ? Math.round((got / total) * 100) : 0;
}

export const deadline = (attempt, assessment) =>
  new Date(attempt.startedAt.getTime() + assessment.durationMin * 60 * 1000);

// If time has run out, close the attempt automatically using the autosaved answers.
export async function finalizeIfExpired(attempt) {
  if (attempt.status !== 'IN_PROGRESS') return attempt;
  const assessment = attempt.assessment || await prisma.assessment.findUnique({ where: { id: attempt.assessmentId } });
  const end = deadline(attempt, assessment);
  if (end > new Date()) return attempt;
  const score = await gradeAttempt(attempt);
  return prisma.assessmentAttempt.update({
    where: { id: attempt.id },
    data: { status: 'EXPIRED', finishedAt: end, score },
    include: { assessment: true }
  });
}
