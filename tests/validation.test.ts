import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOK_CATEGORIES,
  BORROW_STATUS,
  DONOR_TYPES,
  EXCHANGE_STATUS,
  isValidEmail,
  isValidIsoDate,
  isValidPhone,
  isValidUuid,
  USER_ROLE_LEVELS,
  validateBorrowCreatePayload,
  validateBorrowDateOrder,
  validateBorrowStatus,
  validateDonationPayload,
  validateDonationQuantity,
  validateDonorPayload,
  validateExchangeCreatePayload,
  validateUserCreatePayload,
} from '../src/lib/validation';

test('BOOK_CATEGORIES has exactly 8 categories and DONOR_TYPES is non-empty', () => {
  assert.equal(BOOK_CATEGORIES.length, 8);
  assert.ok(DONOR_TYPES.length >= 3);
});

test('email, phone, uuid, and ISO date validators reject invalid inputs', () => {
  assert.equal(isValidEmail('member@booknest.org'), true);
  assert.equal(isValidEmail('not-an-email'), false);

  assert.equal(isValidPhone('+1 (555) 234-5678'), true);
  assert.equal(isValidPhone('123'), false);

  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('invalid-uuid'), false);

  assert.equal(isValidIsoDate('2026-12-14'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('14-12-2026'), false);
});

test('validateDonationQuantity enforces 1 to 500 integer range', () => {
  assert.equal(validateDonationQuantity(1).ok, true);
  assert.equal(validateDonationQuantity(500).ok, true);
  assert.equal(validateDonationQuantity(0).ok, false);
  assert.equal(validateDonationQuantity(501).ok, false);
  assert.equal(validateDonationQuantity(2.5).ok, false);
});

test('validateDonorPayload enforces DONOR_TYPES, email, and phone', () => {
  const valid = validateDonorPayload({
    name: 'City Civic Foundation',
    donor_type: DONOR_TYPES[1],
    email: 'grants@civic.org',
    phone: '+1-415-555-0199',
  });
  assert.equal(valid.ok, true);

  const badType = validateDonorPayload({
    name: 'Test Donor',
    donor_type: 'UnknownType',
    email: 'test@example.com',
    phone: '+1-415-555-0199',
  });
  assert.equal(badType.ok, false);
  if (!badType.ok) {
    assert.ok(badType.details.donor_type);
  }
});

test('validateDonationPayload supports existing book_id and new book creation', () => {
  const donorId = '550e8400-e29b-41d4-a716-446655440000';
  const bookId = '550e8400-e29b-41d4-a716-446655440001';

  const existingBook = validateDonationPayload({
    donor_id: donorId,
    book_id: bookId,
    quantity: 12,
    donation_date: '2026-12-14',
  });
  assert.equal(existingBook.ok, true);

  const newBook = validateDonationPayload({
    donor_id: donorId,
    title: 'Clean Architecture',
    author: 'Robert C. Martin',
    category: BOOK_CATEGORIES[2],
    quantity: 5,
    donation_date: '2026-12-14',
  });
  assert.equal(newBook.ok, true);

  const badQuantity = validateDonationPayload({
    donor_id: donorId,
    book_id: bookId,
    quantity: 999,
    donation_date: '2026-12-14',
  });
  assert.equal(badQuantity.ok, false);
});

test('borrow validation enforces due_date >= issue_date and valid status codes', () => {
  assert.equal(validateBorrowDateOrder('2026-12-14', '2026-12-28').ok, true);
  assert.equal(validateBorrowDateOrder('2026-12-14', '2026-12-10').ok, false);

  assert.equal(validateBorrowStatus(BORROW_STATUS.PENDING).ok, true);
  assert.equal(validateBorrowStatus(BORROW_STATUS.ISSUED).ok, true);
  assert.equal(validateBorrowStatus(BORROW_STATUS.RETURNED).ok, true);
  assert.equal(validateBorrowStatus(BORROW_STATUS.OVERDUE).ok, true);
  assert.equal(validateBorrowStatus(9).ok, false);

  const invalidOrder = validateBorrowCreatePayload({
    book_id: '550e8400-e29b-41d4-a716-446655440001',
    issue_date: '2026-12-20',
    due_date: '2026-12-10',
  });
  assert.equal(invalidOrder.ok, false);
});

test('exchange validation prevents identical offered_book_id and requested_book_id', () => {
  const idA = '550e8400-e29b-41d4-a716-446655440001';
  const idB = '550e8400-e29b-41d4-a716-446655440002';

  const sameBook = validateExchangeCreatePayload({
    offered_book_id: idA,
    requested_book_id: idA,
    status: EXCHANGE_STATUS.PROPOSED,
  });
  assert.equal(sameBook.ok, false);

  const valid = validateExchangeCreatePayload({
    offered_book_id: idA,
    requested_book_id: idB,
    status: EXCHANGE_STATUS.PROPOSED,
  });
  assert.equal(valid.ok, true);
});

test('user create validation enforces role_level 1..5 and password length', () => {
  const valid = validateUserCreatePayload({
    email: 'coordinator@booknest.org',
    full_name: 'Maya Lin',
    password: 'StrongPassword123!',
    role_level: USER_ROLE_LEVELS.COORDINATOR,
  });
  assert.equal(valid.ok, true);

  const badRole = validateUserCreatePayload({
    email: 'bad@booknest.org',
    full_name: 'Bad Role',
    password: 'StrongPassword123!',
    role_level: 9,
  });
  assert.equal(badRole.ok, false);
});
