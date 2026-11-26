export function assignmentLabel(assignment) {
  if (!assignment) return "";
  return `${assignment.faculty_name} — ${assignment.subject_name} (${assignment.group})`;
}
