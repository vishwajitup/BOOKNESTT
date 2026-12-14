import {
  BOOK_CATEGORIES,
  BORROW_STATUS,
  DONOR_TYPES,
  EXCHANGE_STATUS,
  USER_ROLE_LABELS,
  USER_ROLE_LEVELS,
  type BookCategory,
  type BorrowStatus,
  type DonorType,
  type ExchangeStatus,
  type UserRoleLevel,
} from '@/types/database';

export {
  BOOK_CATEGORIES,
  BORROW_STATUS,
  DONOR_TYPES,
  EXCHANGE_STATUS,
  USER_ROLE_LABELS,
  USER_ROLE_LEVELS,
};

export const MIN_DONATION_QUANTITY = 1;
export const MAX_DONATION_QUANTITY = 500;

export type ValidationSuccess<T> = { ok: true; data: T };
export type ValidationFailure = {
  ok: false;
  error: string;
  details: Record<string, string>;
};
export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

type RecordInput = Record<string, unknown>;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_REGEX = /^\+?[0-9\s\-().]{7,20}$/;
const ISO_DATE_PREFIX_REGEX = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/;

function ok<T>(data: T): ValidationSuccess<T> {
  return { ok: true, data };
}

function fail(
  error: string,
  details: Record<string, string> = {}
): ValidationFailure {
  return { ok: false, error, details };
}

function asRecord(input: unknown): RecordInput | null {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  return input as RecordInput;
}

export function normalizeNonEmptyString(
  value: unknown,
  maxLength = 500
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  return trimmed;
}

export function normalizeOptionalString(
  value: unknown,
  maxLength = 1000
): { valid: true; value: string | null } | { valid: false } {
  if (value === undefined || value === null || value === '') {
    return { valid: true, value: null };
  }
  if (typeof value !== 'string') return { valid: false };
  const trimmed = value.trim();
  if (trimmed.length > maxLength) return { valid: false };
  return { valid: true, value: trimmed || null };
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

export function isValidPhone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!PHONE_ALLOWED_REGEX.test(trimmed)) return false;
  const digitCount = trimmed.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
}

/**
 * Validates an ISO-8601 date string (`YYYY-MM-DD` or full ISO timestamp)
 * and ensures the calendar date actually exists (e.g. rejects 2026-02-30).
 */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const match = ISO_DATE_PREFIX_REGEX.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false;
  }

  if (trimmed.includes('T')) {
    return !Number.isNaN(Date.parse(trimmed));
  }
  return true;
}

export function toIsoDateOnly(value: string): string {
  return value.trim().slice(0, 10);
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isValidBookCategory(value: unknown): value is BookCategory {
  return (
    typeof value === 'string' &&
    (BOOK_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidDonorType(value: unknown): value is DonorType {
  return (
    typeof value === 'string' &&
    (DONOR_TYPES as readonly string[]).includes(value)
  );
}

export function parseInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

export function validateDonationQuantity(
  value: unknown
): ValidationResult<number> {
  const qty = parseInteger(value);
  if (
    qty === null ||
    qty < MIN_DONATION_QUANTITY ||
    qty > MAX_DONATION_QUANTITY
  ) {
    return fail(
      `Quantity must be an integer between ${MIN_DONATION_QUANTITY} and ${MAX_DONATION_QUANTITY}.`,
      {
        quantity: `Must be an integer from ${MIN_DONATION_QUANTITY} to ${MAX_DONATION_QUANTITY}.`,
      }
    );
  }
  return ok(qty);
}

export function validateBorrowStatus(
  value: unknown
): ValidationResult<BorrowStatus> {
  const num = parseInteger(value);
  if (
    num === null ||
    !Object.values(BORROW_STATUS).includes(num as BorrowStatus)
  ) {
    return fail('Invalid borrow status.', {
      status: 'Status must be 0 (Pending), 1 (Issued), 2 (Returned), or 3 (Overdue).',
    });
  }
  return ok(num as BorrowStatus);
}

export function validateExchangeStatus(
  value: unknown
): ValidationResult<ExchangeStatus> {
  const num = parseInteger(value);
  if (
    num === null ||
    !Object.values(EXCHANGE_STATUS).includes(num as ExchangeStatus)
  ) {
    return fail('Invalid exchange status.', {
      status: 'Status must be 0 (Proposed), 1 (Completed), or 2 (Cancelled).',
    });
  }
  return ok(num as ExchangeStatus);
}

export function validateUserRoleLevel(
  value: unknown
): ValidationResult<UserRoleLevel> {
  const num = parseInteger(value);
  if (
    num === null ||
    !Object.values(USER_ROLE_LEVELS).includes(num as UserRoleLevel)
  ) {
    return fail('Invalid user role level.', {
      role_level:
        'role_level must be 1 (Admin), 2 (Coordinator), 3 (Librarian), 4 (Volunteer), or 5 (Member).',
    });
  }
  return ok(num as UserRoleLevel);
}

export function validateBorrowDateOrder(
  issueDate: string,
  dueDate: string
): ValidationResult<{ issue_date: string; due_date: string }> {
  if (!isValidIsoDate(issueDate) || !isValidIsoDate(dueDate)) {
    return fail('Invalid issue_date or due_date.', {
      due_date: 'Both issue_date and due_date must be valid ISO dates.',
    });
  }
  const issueOnly = toIsoDateOnly(issueDate);
  const dueOnly = toIsoDateOnly(dueDate);
  if (dueOnly < issueOnly) {
    return fail('due_date must be on or after issue_date.', {
      due_date: 'due_date must be greater than or equal to issue_date.',
    });
  }
  return ok({ issue_date: issueOnly, due_date: dueOnly });
}

export interface ValidatedDonorInput {
  name?: string;
  donor_type?: DonorType;
  email?: string;
  phone?: string;
  address?: string | null;
  notes?: string | null;
}

export function validateDonorPayload(
  input: unknown,
  options: { partial?: boolean } = {}
): ValidationResult<ValidatedDonorInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid donor payload.');

  const partial = options.partial ?? false;
  const errors: Record<string, string> = {};
  const result: ValidatedDonorInput = {};

  if (!partial || record.name !== undefined) {
    const name = normalizeNonEmptyString(record.name, 200);
    if (!name) {
      errors.name = 'Donor name is required (1–200 characters).';
    } else {
      result.name = name;
    }
  }

  if (!partial || record.donor_type !== undefined) {
    if (!isValidDonorType(record.donor_type)) {
      errors.donor_type = `donor_type must be one of: ${DONOR_TYPES.join(', ')}.`;
    } else {
      result.donor_type = record.donor_type;
    }
  }

  if (!partial || record.email !== undefined) {
    if (!isValidEmail(record.email)) {
      errors.email = 'A valid email address is required.';
    } else {
      result.email = (record.email as string).trim().toLowerCase();
    }
  }

  if (!partial || record.phone !== undefined) {
    if (!isValidPhone(record.phone)) {
      errors.phone = 'A valid phone number (7–15 digits) is required.';
    } else {
      result.phone = (record.phone as string).trim();
    }
  }

  if (record.address !== undefined) {
    const addr = normalizeOptionalString(record.address, 500);
    if (!addr.valid) {
      errors.address = 'Address must be a string up to 500 characters.';
    } else {
      result.address = addr.value;
    }
  }

  if (record.notes !== undefined) {
    const notes = normalizeOptionalString(record.notes, 1000);
    if (!notes.valid) {
      errors.notes = 'Notes must be a string up to 1000 characters.';
    } else {
      result.notes = notes.value;
    }
  }

  if (partial && Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    return fail('At least one updatable field is required.');
  }

  if (Object.keys(errors).length > 0) {
    return fail('Donor validation failed.', errors);
  }

  return ok(result);
}

export interface ValidatedDonationNewBook {
  title: string;
  author: string;
  category: BookCategory;
  isbn: string | null;
  publisher: string | null;
  publication_year: number | null;
  description: string | null;
}

export interface ValidatedDonationInput {
  donor_id: string;
  book_id: string | null;
  new_book: ValidatedDonationNewBook | null;
  quantity: number;
  donation_date: string;
  condition_notes: string | null;
}

export function validateDonationPayload(
  input: unknown
): ValidationResult<ValidatedDonationInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid donation payload.');

  const errors: Record<string, string> = {};

  if (!isValidUuid(record.donor_id)) {
    errors.donor_id = 'A valid donor_id UUID is required.';
  }

  const qtyResult = validateDonationQuantity(record.quantity);
  if (!qtyResult.ok) {
    Object.assign(errors, qtyResult.details);
  }

  const rawDate =
    record.donation_date !== undefined ? record.donation_date : getTodayIsoDate();
  if (!isValidIsoDate(rawDate)) {
    errors.donation_date = 'donation_date must be a valid ISO date (YYYY-MM-DD).';
  }

  const condNotes = normalizeOptionalString(record.condition_notes, 1000);
  if (!condNotes.valid) {
    errors.condition_notes = 'condition_notes must be a string up to 1000 characters.';
  }

  const hasBookId =
    record.book_id !== undefined && record.book_id !== null && record.book_id !== '';
  let bookId: string | null = null;
  let newBook: ValidatedDonationNewBook | null = null;

  if (hasBookId) {
    if (!isValidUuid(record.book_id)) {
      errors.book_id = 'book_id must be a valid UUID.';
    } else {
      bookId = (record.book_id as string).trim();
    }
  } else {
    const bookSource = asRecord(record.book) ?? record;
    const title = normalizeNonEmptyString(bookSource.title, 300);
    const author = normalizeNonEmptyString(bookSource.author, 200);
    const category = bookSource.category;

    if (!title) {
      errors.title = 'Book title is required when creating a new catalog entry.';
    }
    if (!author) {
      errors.author = 'Book author is required when creating a new catalog entry.';
    }
    if (!isValidBookCategory(category)) {
      errors.category = `category must be one of: ${BOOK_CATEGORIES.join(', ')}.`;
    }

    const isbn = normalizeOptionalString(bookSource.isbn, 32);
    if (!isbn.valid) errors.isbn = 'Invalid ISBN.';

    const publisher = normalizeOptionalString(bookSource.publisher, 200);
    if (!publisher.valid) errors.publisher = 'Invalid publisher.';

    const description = normalizeOptionalString(bookSource.description, 2000);
    if (!description.valid) errors.description = 'Invalid description.';

    let publicationYear: number | null = null;
    if (
      bookSource.publication_year !== undefined &&
      bookSource.publication_year !== null &&
      bookSource.publication_year !== ''
    ) {
      const parsedYear = parseInteger(bookSource.publication_year);
      const maxYear = new Date().getUTCFullYear() + 1;
      if (parsedYear === null || parsedYear < 1000 || parsedYear > maxYear) {
        errors.publication_year = `publication_year must be between 1000 and ${maxYear}.`;
      } else {
        publicationYear = parsedYear;
      }
    }

    if (title && author && isValidBookCategory(category)) {
      newBook = {
        title,
        author,
        category,
        isbn: isbn.valid ? isbn.value : null,
        publisher: publisher.valid ? publisher.value : null,
        publication_year: publicationYear,
        description: description.valid ? description.value : null,
      };
    }
  }

  if (Object.keys(errors).length > 0 || !qtyResult.ok) {
    return fail('Donation validation failed.', errors);
  }

  return ok({
    donor_id: (record.donor_id as string).trim(),
    book_id: bookId,
    new_book: newBook,
    quantity: qtyResult.data,
    donation_date: toIsoDateOnly(rawDate as string),
    condition_notes: condNotes.valid ? condNotes.value : null,
  });
}

export interface ValidatedDonationUpdateInput {
  quantity?: number;
  donation_date?: string;
  condition_notes?: string | null;
}

export function validateDonationUpdatePayload(
  input: unknown
): ValidationResult<ValidatedDonationUpdateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid donation update payload.');

  const errors: Record<string, string> = {};
  const result: ValidatedDonationUpdateInput = {};

  if (record.quantity !== undefined) {
    const qty = validateDonationQuantity(record.quantity);
    if (!qty.ok) {
      Object.assign(errors, qty.details);
    } else {
      result.quantity = qty.data;
    }
  }

  if (record.donation_date !== undefined) {
    if (!isValidIsoDate(record.donation_date)) {
      errors.donation_date = 'donation_date must be a valid ISO date.';
    } else {
      result.donation_date = toIsoDateOnly(record.donation_date);
    }
  }

  if (record.condition_notes !== undefined) {
    const condNotes = normalizeOptionalString(record.condition_notes, 1000);
    if (!condNotes.valid) {
      errors.condition_notes = 'condition_notes must be a string up to 1000 characters.';
    } else {
      result.condition_notes = condNotes.value;
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    return fail('At least one updatable field (quantity, donation_date, condition_notes) is required.');
  }

  if (Object.keys(errors).length > 0) {
    return fail('Donation update validation failed.', errors);
  }

  return ok(result);
}

export interface ValidatedBorrowCreateInput {
  book_id: string;
  user_id?: string;
  status?: BorrowStatus;
  issue_date: string;
  due_date: string;
  notes: string | null;
}

export function validateBorrowCreatePayload(
  input: unknown
): ValidationResult<ValidatedBorrowCreateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid borrow payload.');

  const errors: Record<string, string> = {};

  if (!isValidUuid(record.book_id)) {
    errors.book_id = 'A valid book_id UUID is required.';
  }

  let userId: string | undefined;
  if (record.user_id !== undefined && record.user_id !== null && record.user_id !== '') {
    if (!isValidUuid(record.user_id)) {
      errors.user_id = 'user_id must be a valid UUID.';
    } else {
      userId = (record.user_id as string).trim();
    }
  }

  let status: BorrowStatus | undefined;
  if (record.status !== undefined) {
    const statusRes = validateBorrowStatus(record.status);
    if (!statusRes.ok) {
      Object.assign(errors, statusRes.details);
    } else {
      status = statusRes.data;
    }
  }

  const issueRaw =
    record.issue_date !== undefined ? record.issue_date : getTodayIsoDate();
  if (!isValidIsoDate(issueRaw)) {
    errors.issue_date = 'issue_date must be a valid ISO date.';
  }

  const defaultDue = (() => {
    const base = isValidIsoDate(issueRaw)
      ? new Date(`${toIsoDateOnly(issueRaw)}T00:00:00.000Z`)
      : new Date();
    base.setUTCDate(base.getUTCDate() + 14);
    return base.toISOString().slice(0, 10);
  })();

  const dueRaw = record.due_date !== undefined ? record.due_date : defaultDue;
  if (!isValidIsoDate(dueRaw)) {
    errors.due_date = 'due_date must be a valid ISO date.';
  }

  if (isValidIsoDate(issueRaw) && isValidIsoDate(dueRaw)) {
    const orderRes = validateBorrowDateOrder(issueRaw, dueRaw);
    if (!orderRes.ok) {
      Object.assign(errors, orderRes.details);
    }
  }

  const notes = normalizeOptionalString(record.notes, 1000);
  if (!notes.valid) {
    errors.notes = 'notes must be a string up to 1000 characters.';
  }

  if (Object.keys(errors).length > 0) {
    return fail('Borrow request validation failed.', errors);
  }

  return ok({
    book_id: (record.book_id as string).trim(),
    user_id: userId,
    status,
    issue_date: toIsoDateOnly(issueRaw as string),
    due_date: toIsoDateOnly(dueRaw as string),
    notes: notes.valid ? notes.value : null,
  });
}

export interface ValidatedBorrowUpdateInput {
  status?: BorrowStatus;
  issue_date?: string;
  due_date?: string;
  return_date?: string | null;
  notes?: string | null;
}

export function validateBorrowUpdatePayload(
  input: unknown
): ValidationResult<ValidatedBorrowUpdateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid borrow update payload.');

  const errors: Record<string, string> = {};
  const result: ValidatedBorrowUpdateInput = {};

  if (record.status !== undefined) {
    const statusRes = validateBorrowStatus(record.status);
    if (!statusRes.ok) {
      Object.assign(errors, statusRes.details);
    } else {
      result.status = statusRes.data;
    }
  }

  if (record.issue_date !== undefined) {
    if (!isValidIsoDate(record.issue_date)) {
      errors.issue_date = 'issue_date must be a valid ISO date.';
    } else {
      result.issue_date = toIsoDateOnly(record.issue_date);
    }
  }

  if (record.due_date !== undefined) {
    if (!isValidIsoDate(record.due_date)) {
      errors.due_date = 'due_date must be a valid ISO date.';
    } else {
      result.due_date = toIsoDateOnly(record.due_date);
    }
  }

  if (record.return_date !== undefined) {
    if (record.return_date === null || record.return_date === '') {
      result.return_date = null;
    } else if (!isValidIsoDate(record.return_date)) {
      errors.return_date = 'return_date must be a valid ISO date.';
    } else {
      result.return_date = toIsoDateOnly(record.return_date);
    }
  }

  if (record.notes !== undefined) {
    const notes = normalizeOptionalString(record.notes, 1000);
    if (!notes.valid) {
      errors.notes = 'notes must be a string up to 1000 characters.';
    } else {
      result.notes = notes.value;
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    return fail('At least one field to update is required.');
  }

  if (Object.keys(errors).length > 0) {
    return fail('Borrow update validation failed.', errors);
  }

  return ok(result);
}

export interface ValidatedExchangeCreateInput {
  offered_book_id: string;
  requested_book_id: string;
  proposer_id?: string;
  status?: ExchangeStatus;
  notes: string | null;
}

export function validateExchangeCreatePayload(
  input: unknown
): ValidationResult<ValidatedExchangeCreateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid exchange payload.');

  const errors: Record<string, string> = {};

  if (!isValidUuid(record.offered_book_id)) {
    errors.offered_book_id = 'A valid offered_book_id UUID is required.';
  }
  if (!isValidUuid(record.requested_book_id)) {
    errors.requested_book_id = 'A valid requested_book_id UUID is required.';
  }

  if (
    isValidUuid(record.offered_book_id) &&
    isValidUuid(record.requested_book_id) &&
    record.offered_book_id.trim().toLowerCase() ===
      record.requested_book_id.trim().toLowerCase()
  ) {
    errors.requested_book_id =
      'offered_book_id and requested_book_id must be different books.';
  }

  let proposerId: string | undefined;
  if (
    record.proposer_id !== undefined &&
    record.proposer_id !== null &&
    record.proposer_id !== ''
  ) {
    if (!isValidUuid(record.proposer_id)) {
      errors.proposer_id = 'proposer_id must be a valid UUID.';
    } else {
      proposerId = (record.proposer_id as string).trim();
    }
  }

  let status: ExchangeStatus | undefined;
  if (record.status !== undefined) {
    const statusRes = validateExchangeStatus(record.status);
    if (!statusRes.ok) {
      Object.assign(errors, statusRes.details);
    } else {
      status = statusRes.data;
    }
  }

  const notes = normalizeOptionalString(record.notes, 1000);
  if (!notes.valid) {
    errors.notes = 'notes must be a string up to 1000 characters.';
  }

  if (Object.keys(errors).length > 0) {
    return fail('Exchange validation failed.', errors);
  }

  return ok({
    offered_book_id: (record.offered_book_id as string).trim(),
    requested_book_id: (record.requested_book_id as string).trim(),
    proposer_id: proposerId,
    status,
    notes: notes.valid ? notes.value : null,
  });
}

export interface ValidatedExchangeUpdateInput {
  status?: ExchangeStatus;
  notes?: string | null;
}

export function validateExchangeUpdatePayload(
  input: unknown
): ValidationResult<ValidatedExchangeUpdateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid exchange update payload.');

  const errors: Record<string, string> = {};
  const result: ValidatedExchangeUpdateInput = {};

  if (record.status !== undefined) {
    const statusRes = validateExchangeStatus(record.status);
    if (!statusRes.ok) {
      Object.assign(errors, statusRes.details);
    } else {
      result.status = statusRes.data;
    }
  }

  if (record.notes !== undefined) {
    const notes = normalizeOptionalString(record.notes, 1000);
    if (!notes.valid) {
      errors.notes = 'notes must be a string up to 1000 characters.';
    } else {
      result.notes = notes.value;
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    return fail('At least one field (status, notes) is required.');
  }

  if (Object.keys(errors).length > 0) {
    return fail('Exchange update validation failed.', errors);
  }

  return ok(result);
}

export interface ValidatedUserCreateInput {
  email: string;
  full_name: string;
  password: string;
  role_level: UserRoleLevel;
  phone: string | null;
  is_active: boolean;
}

export function validateUserCreatePayload(
  input: unknown
): ValidationResult<ValidatedUserCreateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid user payload.');

  const errors: Record<string, string> = {};

  if (!isValidEmail(record.email)) {
    errors.email = 'A valid email address is required.';
  }

  const fullName = normalizeNonEmptyString(record.full_name, 150);
  if (!fullName) {
    errors.full_name = 'full_name is required (1–150 characters).';
  }

  const password =
    typeof record.password === 'string' ? record.password : '';
  if (password.length < 8 || password.length > 128) {
    errors.password = 'password must be between 8 and 128 characters.';
  }

  const roleRaw =
    record.role_level !== undefined ? record.role_level : USER_ROLE_LEVELS.MEMBER;
  const roleRes = validateUserRoleLevel(roleRaw);
  if (!roleRes.ok) {
    Object.assign(errors, roleRes.details);
  }

  let phone: string | null = null;
  if (record.phone !== undefined && record.phone !== null && record.phone !== '') {
    if (!isValidPhone(record.phone)) {
      errors.phone = 'Invalid phone number format.';
    } else {
      phone = (record.phone as string).trim();
    }
  }

  let isActive = true;
  if (record.is_active !== undefined) {
    if (typeof record.is_active !== 'boolean') {
      errors.is_active = 'is_active must be a boolean.';
    } else {
      isActive = record.is_active;
    }
  }

  if (Object.keys(errors).length > 0 || !roleRes.ok || !fullName) {
    return fail('User validation failed.', errors);
  }

  return ok({
    email: (record.email as string).trim().toLowerCase(),
    full_name: fullName,
    password,
    role_level: roleRes.data,
    phone,
    is_active: isActive,
  });
}

export interface ValidatedUserUpdateInput {
  full_name?: string;
  role_level?: UserRoleLevel;
  phone?: string | null;
  is_active?: boolean;
}

export function validateUserUpdatePayload(
  input: unknown
): ValidationResult<ValidatedUserUpdateInput> {
  const record = asRecord(input);
  if (!record) return fail('Invalid user update payload.');

  const errors: Record<string, string> = {};
  const result: ValidatedUserUpdateInput = {};

  if (record.full_name !== undefined) {
    const fullName = normalizeNonEmptyString(record.full_name, 150);
    if (!fullName) {
      errors.full_name = 'full_name must be 1–150 characters.';
    } else {
      result.full_name = fullName;
    }
  }

  if (record.role_level !== undefined) {
    const roleRes = validateUserRoleLevel(record.role_level);
    if (!roleRes.ok) {
      Object.assign(errors, roleRes.details);
    } else {
      result.role_level = roleRes.data;
    }
  }

  if (record.phone !== undefined) {
    if (record.phone === null || record.phone === '') {
      result.phone = null;
    } else if (!isValidPhone(record.phone)) {
      errors.phone = 'Invalid phone number format.';
    } else {
      result.phone = (record.phone as string).trim();
    }
  }

  if (record.is_active !== undefined) {
    if (typeof record.is_active !== 'boolean') {
      errors.is_active = 'is_active must be a boolean.';
    } else {
      result.is_active = record.is_active;
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    return fail('At least one field to update is required.');
  }

  if (Object.keys(errors).length > 0) {
    return fail('User update validation failed.', errors);
  }

  return ok(result);
}

export function parsePagination(searchParams: URLSearchParams): {
  page: number;
  limit: number;
  from: number;
  to: number;
} {
  const rawPage = parseInteger(searchParams.get('page'));
  const rawLimit = parseInteger(searchParams.get('limit'));
  const page = rawPage !== null && rawPage >= 1 ? rawPage : 1;
  const limit =
    rawLimit !== null && rawLimit >= 1 ? Math.min(rawLimit, 100) : 50;
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return { page, limit, from, to };
}
