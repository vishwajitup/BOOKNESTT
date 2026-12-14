import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  atomicAdjustBookCopies,
  atomicDecrementAvailableCopy,
  atomicRestoreAvailableCopy,
  fetchLatestDonationDatesMap,
} from '../src/lib/library-helpers';
import { apiError, apiSuccess, parseJsonBody } from '../src/lib/api-response';

interface BookRecord {
  id: string;
  title: string;
  total_copies: number;
  available_copies: number;
}

function createMockSupabase(initialBooks: BookRecord[], donations: Array<{ donor_id: string; donation_date: string }> = []) {
  const books = new Map(initialBooks.map((b) => [b.id, { ...b }]));

  const client = {
    from(table: string) {
      if (table === 'donations') {
        const filters: { inIds?: string[] } = {};
        const builder = {
          select() {
            return builder;
          },
          in(_col: string, ids: string[]) {
            filters.inIds = ids;
            return builder;
          },
          order() {
            const rows = donations
              .filter((d) => !filters.inIds || filters.inIds.includes(d.donor_id))
              .sort((a, b) => b.donation_date.localeCompare(a.donation_date));
            return Promise.resolve({ data: rows, error: null });
          },
        };
        return builder;
      }

      if (table === 'books') {
        let mode: 'select' | 'update' = 'select';
        let updatePatch: Partial<BookRecord> = {};
        const eqs: Record<string, unknown> = {};
        let gtAvailable: number | null = null;

        const execute = () => {
          const id = eqs.id as string;
          const book = books.get(id);
          if (!book) return { data: null, error: null };

          if (mode === 'select') {
            return { data: { ...book }, error: null };
          }

          if (
            eqs.available_copies !== undefined &&
            book.available_copies !== eqs.available_copies
          ) {
            return { data: null, error: null };
          }
          if (
            eqs.total_copies !== undefined &&
            book.total_copies !== eqs.total_copies
          ) {
            return { data: null, error: null };
          }
          if (gtAvailable !== null && !(book.available_copies > gtAvailable)) {
            return { data: null, error: null };
          }

          const updated = { ...book, ...updatePatch };
          books.set(id, updated);
          return { data: { ...updated }, error: null };
        };

        const builder = {
          select() {
            return builder;
          },
          update(patch: Partial<BookRecord>) {
            mode = 'update';
            updatePatch = patch;
            return builder;
          },
          eq(col: string, val: unknown) {
            eqs[col] = val;
            return builder;
          },
          gt(col: string, val: number) {
            if (col === 'available_copies') gtAvailable = val;
            return builder;
          },
          maybeSingle() {
            return Promise.resolve(execute());
          },
        };
        return builder;
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client: client as unknown as SupabaseClient, books };
}

test('atomicDecrementAvailableCopy returns 404 when book is missing', async () => {
  const { client } = createMockSupabase([]);
  const result = await atomicDecrementAvailableCopy(client, 'missing-id');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errorResponse.status, 404);
  }
});

test('atomicDecrementAvailableCopy returns 409 when available_copies is 0', async () => {
  const { client } = createMockSupabase([
    { id: 'b1', title: 'Empty Stock Book', total_copies: 3, available_copies: 0 },
  ]);
  const result = await atomicDecrementAvailableCopy(client, 'b1');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errorResponse.status, 409);
  }
});

test('atomicDecrementAvailableCopy decrements available_copies by 1 when available', async () => {
  const { client, books } = createMockSupabase([
    { id: 'b1', title: 'Dune', total_copies: 4, available_copies: 2 },
  ]);
  const result = await atomicDecrementAvailableCopy(client, 'b1');
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.book.available_copies, 1);
  }
  assert.equal(books.get('b1')?.available_copies, 1);
});

test('atomicRestoreAvailableCopy restores copy and caps at total_copies', async () => {
  const { client } = createMockSupabase([
    { id: 'b1', title: 'Dune', total_copies: 2, available_copies: 1 },
  ]);

  const first = await atomicRestoreAvailableCopy(client, 'b1');
  assert.equal(first.ok, true);
  if (first.ok) assert.equal(first.book.available_copies, 2);

  // Restoring again must remain capped at total_copies = 2
  const second = await atomicRestoreAvailableCopy(client, 'b1');
  assert.equal(second.ok, true);
  if (second.ok) assert.equal(second.book.available_copies, 2);
});

test('atomicAdjustBookCopies increments stock and blocks reduction below borrowed copies', async () => {
  const { client } = createMockSupabase([
    { id: 'b1', title: 'Sapiens', total_copies: 5, available_copies: 2 },
  ]);

  const inc = await atomicAdjustBookCopies(client, 'b1', 3);
  assert.equal(inc.ok, true);
  if (inc.ok) {
    assert.equal(inc.book.total_copies, 8);
    assert.equal(inc.book.available_copies, 5);
  }

  // Only 5 available out of 8 (3 are borrowed), so removing 6 must fail with 409
  const badDec = await atomicAdjustBookCopies(client, 'b1', -6);
  assert.equal(badDec.ok, false);
  if (!badDec.ok) {
    assert.equal(badDec.errorResponse.status, 409);
  }
});

test('fetchLatestDonationDatesMap computes the latest donation date per donor', async () => {
  const { client } = createMockSupabase([], [
    { donor_id: 'd1', donation_date: '2026-01-10' },
    { donor_id: 'd1', donation_date: '2026-11-22' },
    { donor_id: 'd2', donation_date: '2026-05-01' },
  ]);

  const map = await fetchLatestDonationDatesMap(client, ['d1', 'd2', 'd3']);
  assert.equal(map.get('d1'), '2026-11-22');
  assert.equal(map.get('d2'), '2026-05-01');
  assert.equal(map.get('d3'), undefined);
});

test('api-response helpers format success, error, and reject non-object JSON', async () => {
  const okRes = apiSuccess({ ok: true }, 201);
  assert.equal(okRes.status, 201);
  assert.deepEqual(await okRes.json(), { ok: true });

  const errRes = apiError('Conflict', 409, 'OUT_OF_STOCK');
  assert.equal(errRes.status, 409);
  assert.deepEqual(await errRes.json(), {
    error: 'Conflict',
    code: 'OUT_OF_STOCK',
  });

  const arrayReq = new Request('http://localhost/api/test', {
    method: 'POST',
    body: JSON.stringify([1, 2, 3]),
  });
  const parsedArray = await parseJsonBody(arrayReq);
  assert.ok(parsedArray.error);
  assert.equal(parsedArray.error.status, 400);

  const badReq = new Request('http://localhost/api/test', {
    method: 'POST',
    body: '{invalid-json',
  });
  const parsedBad = await parseJsonBody(badReq);
  assert.ok(parsedBad.error);
  assert.equal(parsedBad.error.status, 400);
});
