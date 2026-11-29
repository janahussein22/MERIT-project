export function calculateMatch(candidateSkills, jobSkills) {
  const normalize = (s) => s.trim().toLowerCase();
  const candidate = new Set(candidateSkills.map((s) => normalize(s.skill?.name || s.name || s)));
  const required = jobSkills.map((s) => normalize(s.skill?.name || s.name || s));
  const matching = required.filter((s) => candidate.has(s));
  const missing = required.filter((s) => !candidate.has(s));
  const score = required.length ? Math.round((matching.length / required.length) * 100) : 0;
  let explanation = '';
  if (score >= 80) explanation = 'Strong match: most required skills are already present.';
  else if (score >= 50) explanation = 'Good potential match: several required skills are present, with a few gaps.';
  else explanation = 'Low match currently: the profile is missing several required skills.';
  return { score, matchingSkills: matching, missingSkills: missing, explanation };
}
