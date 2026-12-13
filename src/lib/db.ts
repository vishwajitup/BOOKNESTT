export const BOOK_CATEGORIES = [
  'Textbooks',
  'Science & Tech',
  'Fiction',
  'Reference',
  "Children's",
  'Competitive Exams',
  'Humanities',
  'Biographies',
] as const;

export const ROLE_LABELS: Record<number, string> = {
  1: 'Admin / Librarian',
  2: 'School Coordinator',
  3: 'Community Member',
  4: 'Student',
  5: 'Professor',
};

export const ALL_ROLE_TYPES = [1, 2, 3, 4, 5] as const;

export function roleLabel(type: number): string {
  return ROLE_LABELS[type] ?? 'Community Member';
}
