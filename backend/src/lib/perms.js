import { unjson } from './http.js';

export const PERMISSIONS = {
  'company.manage': 'Edit company profile',
  'jobs.manage': 'Create, edit, publish and close jobs',
  'applications.view': 'View applicants and their CVs',
  'applications.manage': 'Move applicants, add notes, compare',
  'interviews.manage': 'Schedule interviews and write reports',
  'assessments.manage': 'Assign assessments to applicants',
  'talent.view': 'Search talent and unlock CVs',
  'analytics.view': 'View analytics',
  'team.manage': 'Invite and manage team members',
  'learning.manage': 'Assign learning courses'
};
export const ALL_PERMS = Object.keys(PERMISSIONS);

export function rolePerms(role) {
  if (role.isSystem && role.name === 'Owner') return ALL_PERMS;
  return unjson(role.permissions, []).filter((p) => ALL_PERMS.includes(p));
}
