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

export const BOOK_CONDITIONS = ['New', 'Good', 'Fair', 'Gently Used'] as const;

export const DONOR_TYPES = [
  'Community Member',
  'Individual',
  'School / College',
] as const;

export const BORROW_STATUS_LABELS: Record<number, string> = {
  0: 'Pending',
  1: 'Issued',
  2: 'Returned',
  3: 'Overdue',
};

export const EXCHANGE_STATUS_LABELS: Record<number, string> = {
  0: 'Proposed',
  1: 'Completed',
  2: 'Cancelled',
};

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
