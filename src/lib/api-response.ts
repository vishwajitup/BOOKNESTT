import { NextResponse } from 'next/server';

export interface ApiErrorBody {
  error: string;
  code: string;
  details?: Record<string, string> | string[];
}

export function apiSuccess<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, { status });
}

export function apiError(
  error: string,
  status: number,
  code = 'API_ERROR',
  details?: Record<string, string> | string[]
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = { error, code };
  if (details !== undefined) {
    body.details = details;
  }
  return NextResponse.json(body, { status });
}

export async function parseJsonBody(
  request: Request
): Promise<{ data: unknown; error: NextResponse<ApiErrorBody> | null }> {
  try {
    const data = await request.json();
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return {
        data: null,
        error: apiError('Request body must be a JSON object.', 400, 'INVALID_BODY'),
      };
    }
    return { data, error: null };
  } catch {
    return {
      data: null,
      error: apiError('Malformed JSON in request body.', 400, 'INVALID_JSON'),
    };
  }
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return 'An unexpected error occurred.';
}
