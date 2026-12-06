import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiSuccessResponse,
  CreateSymptomPayload,
  SymptomLog,
} from '../shared/types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];
  public readonly isAuthExpired: boolean;
  public readonly isNetworkError: boolean;

  constructor(options: {
    message: string;
    status: number;
    code: string;
    details?: ApiErrorDetail[];
    isAuthExpired?: boolean;
    isNetworkError?: boolean;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.isAuthExpired = options.isAuthExpired ?? false;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

export type TokenProvider = (forceRefresh?: boolean) => Promise<string | null>;

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function requestWithAuth<T>(
  url: string,
  options: RequestInit,
  getToken: TokenProvider,
  hasRetriedAuth: boolean = false,
): Promise<T> {
  const token = await getToken(hasRetriedAuth);
  if (!token) {
    throw new ApiClientError({
      message: 'Your session has expired. Please sign in again to continue.',
      status: 401,
      code: 'AUTH_MISSING',
      isAuthExpired: true,
    });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new ApiClientError({
      message: 'Network error: unable to reach the HealthTrack server. Check your connection and retry.',
      status: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  }

  // Retry once with a force-refreshed Firebase ID token if 401 occurs
  if (response.status === 401 && !hasRetriedAuth) {
    return requestWithAuth<T>(url, options, getToken, true);
  }

  if (!response.ok) {
    const errBody = await parseJsonSafe<ApiErrorResponse>(response);
    const isAuthExpired =
      response.status === 401 ||
      errBody?.code === 'AUTH_EXPIRED' ||
      errBody?.code === 'AUTH_INVALID';

    throw new ApiClientError({
      message:
        errBody?.error ||
        (response.status === 401
          ? 'Your authentication session expired. Please sign in again.'
          : response.status === 403
            ? 'You are not authorized to access these patient records.'
            : 'Request failed. Please try again.'),
      status: response.status,
      code: errBody?.code || `HTTP_${response.status}`,
      details: errBody?.details,
      isAuthExpired,
    });
  }

  const data = await parseJsonSafe<T>(response);
  if (!data) {
    throw new ApiClientError({
      message: 'Received an unexpected empty response from the server.',
      status: response.status,
      code: 'INVALID_RESPONSE',
    });
  }

  return data;
}

export async function fetchPatientSymptoms(
  patientId: string,
  getToken: TokenProvider,
): Promise<SymptomLog[]> {
  const res = await requestWithAuth<ApiSuccessResponse<SymptomLog[]>>(
    `/api/patients/${encodeURIComponent(patientId)}/symptoms`,
    { method: 'GET' },
    getToken,
  );
  return res.data;
}

export async function createPatientSymptom(
  patientId: string,
  payload: CreateSymptomPayload,
  getToken: TokenProvider,
  idempotencyKey?: string,
): Promise<{ record: SymptomLog; duplicate: boolean }> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['X-Idempotency-Key'] = idempotencyKey;
  }

  const res = await requestWithAuth<ApiSuccessResponse<SymptomLog>>(
    `/api/patients/${encodeURIComponent(patientId)}/symptoms`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
    getToken,
  );

  return {
    record: res.data,
    duplicate: Boolean(res.meta?.duplicate),
  };
}
