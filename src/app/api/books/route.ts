import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, getErrorMessage } from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import {
  BOOK_CATEGORIES,
  isValidBookCategory,
  isValidUuid,
  parsePagination,
} from '@/lib/validation';
import type { Book, BookWithDonor } from '@/types/database';

interface BookJoinRow extends Book {
  donors?: { name: string } | Array<{ name: string }> | null;
}

function mapBookWithDonor(row: BookJoinRow): BookWithDonor {
  const { donors, ...book } = row;
  const donorName = Array.isArray(donors)
    ? donors[0]?.name ?? null
    : donors?.name ?? null;
  return {
    ...book,
    donor_name: donorName,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase } = auth;
  const searchParams = request.nextUrl.searchParams;
  const category = searchParams.get('category');
  const search = searchParams.get('search')?.trim();
  const donorId = searchParams.get('donor_id');
  const availableOnly = searchParams.get('available_only') === 'true';
  const { page, limit, from, to } = parsePagination(searchParams);

  if (category && !isValidBookCategory(category)) {
    return apiError(
      `Invalid category filter. Expected one of: ${BOOK_CATEGORIES.join(', ')}.`,
      400,
      'INVALID_CATEGORY'
    );
  }

  if (donorId && !isValidUuid(donorId)) {
    return apiError('Invalid donor_id UUID.', 400, 'INVALID_DONOR_ID');
  }

  try {
    let query = adminSupabase
      .from('books')
      .select('*, donors:donor_id(name)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (category) {
      query = query.eq('category', category);
    }
    if (donorId) {
      query = query.eq('donor_id', donorId);
    }
    if (availableOnly) {
      query = query.gt('available_copies', 0);
    }
    if (search) {
      const escaped = search.replace(/[%_,()]/g, ' ').trim();
      if (escaped) {
        query = query.or(
          `title.ilike.%${escaped}%,author.ilike.%${escaped}%,isbn.ilike.%${escaped}%`
        );
      }
    }

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch books catalog: ${error.message}`,
        500,
        'BOOKS_FETCH_ERROR'
      );
    }

    const books = ((data ?? []) as BookJoinRow[]).map(mapBookWithDonor);

    return apiSuccess({
      books,
      pagination: {
        page,
        limit,
        total: count ?? books.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BOOKS_ERROR');
  }
}
