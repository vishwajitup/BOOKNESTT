export const BOOK_CATEGORIES = [
  'Fiction',
  'Non-Fiction',
  'Science & Technology',
  'History & Biography',
  'Literature & Arts',
  'Children & Young Adult',
  'Reference & Academic',
  'Philosophy & Self-Help',
] as const;

export type BookCategory = (typeof BOOK_CATEGORIES)[number];

export const DONOR_TYPES = [
  'Individual',
  'Organization',
  'Publisher',
  'Educational Institution',
  'Government Agency',
] as const;

export type DonorType = (typeof DONOR_TYPES)[number];

export const BORROW_STATUS = {
  PENDING: 0,
  ISSUED: 1,
  RETURNED: 2,
  OVERDUE: 3,
} as const;

export type BorrowStatus = (typeof BORROW_STATUS)[keyof typeof BORROW_STATUS];

export const BORROW_STATUS_LABELS: Record<BorrowStatus, string> = {
  0: 'Pending',
  1: 'Issued',
  2: 'Returned',
  3: 'Overdue',
};

export const ACTIVE_BORROW_STATUSES: readonly BorrowStatus[] = [
  BORROW_STATUS.ISSUED,
  BORROW_STATUS.OVERDUE,
];

export const EXCHANGE_STATUS = {
  PROPOSED: 0,
  COMPLETED: 1,
  CANCELLED: 2,
} as const;

export type ExchangeStatus = (typeof EXCHANGE_STATUS)[keyof typeof EXCHANGE_STATUS];

export const EXCHANGE_STATUS_LABELS: Record<ExchangeStatus, string> = {
  0: 'Proposed',
  1: 'Completed',
  2: 'Cancelled',
};

export const USER_ROLE_LEVELS = {
  ADMIN: 1,
  COORDINATOR: 2,
  LIBRARIAN: 3,
  VOLUNTEER: 4,
  MEMBER: 5,
} as const;

export type UserRoleLevel = (typeof USER_ROLE_LEVELS)[keyof typeof USER_ROLE_LEVELS];

export const USER_ROLE_LABELS: Record<UserRoleLevel, string> = {
  1: 'Admin',
  2: 'Coordinator',
  3: 'Librarian',
  4: 'Volunteer',
  5: 'Member',
};

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role_level: UserRoleLevel;
  role_name: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Donor {
  id: string;
  name: string;
  donor_type: DonorType;
  email: string;
  phone: string;
  address: string | null;
  notes: string | null;
  previous_donation: string | null;
  created_at: string;
  updated_at: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string | null;
  category: BookCategory;
  publisher: string | null;
  publication_year: number | null;
  description: string | null;
  donor_id: string | null;
  total_copies: number;
  available_copies: number;
  created_at: string;
  updated_at: string;
}

export interface BookWithDonor extends Book {
  donor_name: string | null;
}

export interface Donation {
  id: string;
  donor_id: string;
  book_id: string;
  quantity: number;
  donation_date: string;
  condition_notes: string | null;
  logged_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BorrowRecord {
  id: string;
  book_id: string;
  user_id: string;
  status: BorrowStatus;
  issue_date: string;
  due_date: string;
  return_date: string | null;
  notes: string | null;
  processed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookExchange {
  id: string;
  offered_book_id: string;
  requested_book_id: string;
  proposer_id: string;
  approved_by: string | null;
  status: ExchangeStatus;
  notes: string | null;
  proposed_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
