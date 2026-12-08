import { HttpErrorResponse } from '@angular/common/http';

/** One field error from an RFC 9457 problem (`errors[]`). `code` is the specification's VAL-nn. */
export interface ApiFieldError {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

/** The RFC 9457 `application/problem+json` body every contract returns on error (`_common.yaml#Problem`). */
export interface ProblemDetails {
  readonly type?: string;
  readonly title?: string;
  readonly status?: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly correlationId?: string;
  readonly errors?: readonly ApiFieldError[];
}

export type ApiErrorKind =
  | 'network'
  | 'validation'
  | 'conflict'
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'server'
  | 'client';

/**
 * Every failed API call reaches feature code as an `ApiError` (mapped by `problemInterceptor`), so a
 * store never has to understand `HttpErrorResponse`.
 */
/** Wording used only when no translator is available (unit tests, before bundles load). Shown text comes from `common.offline.*`. */
const OFFLINE_FALLBACK: Readonly<Record<string, string>> = {
  'common.offline.title': 'You appear to be offline', // i18n-ok: fallback before the text bundle is available
  'common.offline.detail': "We couldn't reach the service. Check your connection and try again.", // i18n-ok: fallback
};
const offlineFallback = (key: string): string => OFFLINE_FALLBACK[key] ?? key;

export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string;
  readonly instance: string | null;
  readonly correlationId: string | null;
  readonly fieldErrors: readonly ApiFieldError[];
  readonly kind: ApiErrorKind;
  /** RFC 9457 extension members of the problem (anything beyond the standard and WC members), e.g. VAL-05 `matches` (CR-F3-07). */
  readonly extensions: Readonly<Record<string, unknown>>;

  constructor(init: {
    status: number;
    title: string;
    detail?: string;
    type?: string;
    instance?: string | null;
    correlationId?: string | null;
    fieldErrors?: readonly ApiFieldError[];
    extensions?: Readonly<Record<string, unknown>>;
  }) {
    super(init.detail || init.title);
    this.name = 'ApiError';
    this.status = init.status;
    this.title = init.title;
    this.detail = init.detail ?? '';
    this.type = init.type ?? 'about:blank';
    this.instance = init.instance ?? null;
    this.correlationId = init.correlationId ?? null;
    this.fieldErrors = init.fieldErrors ?? [];
    this.kind = kindFor(init.status);
    this.extensions = init.extensions ?? {};
  }

  get isConflict(): boolean {
    return this.status === 412;
  }

  get isValidation(): boolean {
    return this.status === 422 || this.status === 400;
  }

  /** Errors for one field, for mapping to a form control. */
  errorsFor(field: string): readonly ApiFieldError[] {
    return this.fieldErrors.filter((e) => e.field === field);
  }

  /** `{ [field]: { [code]: message } }`, ready for `control.setErrors()`. */
  toControlErrors(): Record<string, Record<string, string>> {
    const out: Record<string, Record<string, string>> = {};
    for (const e of this.fieldErrors) {
      (out[e.field] ??= {})[e.code] = e.message;
    }
    return out;
  }

  static fromHttp(err: HttpErrorResponse, correlationId: string | null = null, t: (key: string) => string = offlineFallback): ApiError {
    const problem = readProblem(err.error);
    const status = err.status;
    if (status === 0) {
      return new ApiError({
        status: 0,
        title: t('common.offline.title'),
        detail: t('common.offline.detail'),
        correlationId,
      });
    }
    return new ApiError({
      status,
      title: problem?.title ?? err.statusText ?? 'Request failed',
      detail: problem?.detail ?? '',
      type: problem?.type,
      instance: problem?.instance ?? null,
      correlationId: problem?.correlationId ?? correlationId,
      fieldErrors: problem?.errors ?? [],
      extensions: extensionsOf(err.error),
    });
  }
}

const PROBLEM_MEMBERS = new Set(['type', 'title', 'status', 'detail', 'instance', 'correlationId', 'errors']);

/** The problem body's members other than the standard RFC 9457 ones and the WC members (CR-F3-07). */
function extensionsOf(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  return Object.fromEntries(Object.entries(body as Record<string, unknown>).filter(([k]) => !PROBLEM_MEMBERS.has(k)));
}

function kindFor(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status === 400 || status === 422) return 'validation';
  if (status === 412 || status === 409) return 'conflict';
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status >= 500) return 'server';
  return 'client';
}

function readProblem(body: unknown): ProblemDetails | null {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (value === null || typeof value !== 'object') {
    return null;
  }
  const v = value as Record<string, unknown>;
  const detail = typeof v['detail'] === 'string' ? v['detail'] : undefined;
  const errors = Array.isArray(v['errors'])
    ? (v['errors'] as unknown[]).map((e) => toFieldError(e, detail)).filter((e): e is ApiFieldError => e !== null)
    : undefined;
  return {
    type: typeof v['type'] === 'string' ? v['type'] : undefined,
    title: typeof v['title'] === 'string' ? v['title'] : undefined,
    status: typeof v['status'] === 'number' ? v['status'] : undefined,
    detail: typeof v['detail'] === 'string' ? v['detail'] : undefined,
    instance: typeof v['instance'] === 'string' ? v['instance'] : undefined,
    correlationId: typeof v['correlationId'] === 'string' ? v['correlationId'] : undefined,
    errors,
  };
}

/**
 * One `errors[]` item. Deal Studio's service (slice 1a) sends `{ code, field? }` with no `message`, and leaves `field`
 * out for a refusal about the whole record: the item is kept, with the problem's `detail` as its message (else the
 * code) and an empty field. Only an item without a code is dropped.
 */
function toFieldError(e: unknown, detail: string | undefined): ApiFieldError | null {
  if (e === null || typeof e !== 'object') return null;
  const r = e as Record<string, unknown>;
  if (typeof r['code'] !== 'string' || !r['code']) return null;
  return {
    field: typeof r['field'] === 'string' ? r['field'] : '',
    code: r['code'],
    message: typeof r['message'] === 'string' && r['message'] ? r['message'] : detail || r['code'],
  };
}
