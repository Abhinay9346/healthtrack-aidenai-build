import { sortSymptomsAscending } from '../src/shared/analytics';
import type { SymptomLog } from '../src/shared/types';
import { loadFirebaseServerConfig, type FirebaseServerConfig } from './config';

export class RepositoryError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'RepositoryError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface CreateSymptomRecordInput {
  id: string;
  patientId: string;
  description: string;
  severity: number;
  timestamp: string;
}

export interface SymptomRepository {
  createSymptomLog(record: CreateSymptomRecordInput, idToken: string): Promise<SymptomLog>;
  listSymptomLogsByPatient(patientId: string, idToken: string): Promise<SymptomLog[]>;
}

export interface FirestoreRestRepositoryOptions {
  configProvider?: () => FirebaseServerConfig;
  fetchImpl?: typeof fetch;
  /** Number of documents requested per Firestore cursor page (default 500). */
  pageSize?: number;
  /** Safety guard against runaway cursor loops (default 100 pages = 50,000 docs). */
  maxPages?: number;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

interface FirestoreRunQueryRow {
  document?: FirestoreDocument;
  readTime?: string;
}

interface FirestoreCommitResponse {
  commitTime?: string;
  writeResults?: Array<{ updateTime?: string }>;
}

interface FirestoreErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function encodeDatabaseSegment(databaseId: string): string {
  return databaseId === '(default)' ? '(default)' : encodeURIComponent(databaseId);
}

export function mapFirestoreHttpError(status: number, body: FirestoreErrorBody | null): RepositoryError {
  const firestoreStatus = body?.error?.status || '';
  const firestoreMsg = body?.error?.message || '';

  if (status === 401 || firestoreStatus === 'UNAUTHENTICATED') {
    return new RepositoryError(
      'Your authentication token was rejected by Cloud Firestore. Please sign in again.',
      401,
      'FIRESTORE_UNAUTHENTICATED',
    );
  }
  if (status === 403 || firestoreStatus === 'PERMISSION_DENIED') {
    return new RepositoryError(
      'Access denied by Firestore security rules for this patient record.',
      403,
      'FIRESTORE_PERMISSION_DENIED',
    );
  }
  if (status === 409 || firestoreStatus === 'ALREADY_EXISTS') {
    return new RepositoryError(
      'A symptom log with this identifier already exists.',
      409,
      'DUPLICATE_RECORD',
    );
  }
  if (status === 429 || firestoreStatus === 'RESOURCE_EXHAUSTED' || firestoreMsg.includes('Quota exceeded')) {
    return new RepositoryError(
      'Firestore daily quota has been exceeded. Quotas reset at midnight Pacific time.',
      503,
      'FIRESTORE_QUOTA_EXCEEDED',
    );
  }
  return new RepositoryError(
    'Failed to communicate with Cloud Firestore. Please try again shortly.',
    500,
    'DATABASE_ERROR',
  );
}

function parseFirestoreDocument(doc: FirestoreDocument): SymptomLog | null {
  const fields = doc.fields;
  if (!fields) return null;

  const id = fields.id?.stringValue;
  const patientId = fields.patientId?.stringValue;
  const description = fields.description?.stringValue;
  const severityRaw = fields.severity?.integerValue;
  const timestamp = fields.timestamp?.timestampValue;
  const createdAt = fields.createdAt?.timestampValue || doc.createTime || timestamp;

  if (!id || !patientId || !description || severityRaw === undefined || !timestamp || !createdAt) {
    return null;
  }

  const severity = Number.parseInt(severityRaw, 10);
  if (!Number.isInteger(severity)) {
    return null;
  }

  return {
    id,
    patientId,
    description,
    severity,
    timestamp: new Date(timestamp).toISOString(),
    createdAt: new Date(createdAt).toISOString(),
  };
}

/**
 * Persistent Cloud Firestore repository using the Firestore REST v1 API.
 *
 * - Forwards the server-verified Firebase ID token so Cloud Firestore security rules
 *   enforce defense-in-depth alongside Express server-side authorization.
 * - Uses deterministic cursor pagination (`orderBy __name__ ASC` + `startAt` cursor)
 *   to retrieve a patient's complete history without silent 500-document truncation
 *   and without requiring a custom composite index.
 */
export class FirestoreRestRepository implements SymptomRepository {
  private readonly getConfig: () => FirebaseServerConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly pageSize: number;
  private readonly maxPages: number;

  constructor(options: FirestoreRestRepositoryOptions | (() => FirebaseServerConfig) = {}) {
    if (typeof options === 'function') {
      this.getConfig = options;
      this.fetchImpl = globalThis.fetch;
      this.pageSize = 500;
      this.maxPages = 100;
    } else {
      this.getConfig = options.configProvider ?? loadFirebaseServerConfig;
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
      this.pageSize = options.pageSize ?? 500;
      this.maxPages = options.maxPages ?? 100;
    }
  }

  private getDocumentsBaseUrl(): { baseUrl: string; documentRoot: string } {
    const { projectId, firestoreDatabaseId } = this.getConfig();
    const dbSegment = encodeDatabaseSegment(firestoreDatabaseId);
    const documentRoot = `projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents`;
    return {
      baseUrl: `https://firestore.googleapis.com/v1/${documentRoot}`,
      documentRoot,
    };
  }

  async createSymptomLog(record: CreateSymptomRecordInput, idToken: string): Promise<SymptomLog> {
    const { baseUrl, documentRoot } = this.getDocumentsBaseUrl();
    const documentName = `${documentRoot}/symptomLogs/${encodeURIComponent(record.id)}`;

    let response: Response;
    try {
      response = await this.fetchImpl(`${baseUrl}:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: documentName,
                fields: {
                  id: { stringValue: record.id },
                  patientId: { stringValue: record.patientId },
                  description: { stringValue: record.description },
                  severity: { integerValue: String(record.severity) },
                  timestamp: { timestampValue: record.timestamp },
                },
              },
              updateTransforms: [
                {
                  fieldPath: 'createdAt',
                  setToServerValue: 'REQUEST_TIME',
                },
              ],
              currentDocument: {
                exists: false,
              },
            },
          ],
        }),
      });
    } catch {
      throw new RepositoryError(
        'Unable to reach Cloud Firestore. Please check your network connection and retry.',
        503,
        'DATABASE_UNREACHABLE',
      );
    }

    if (!response.ok) {
      let errorBody: FirestoreErrorBody | null = null;
      try {
        errorBody = (await response.json()) as FirestoreErrorBody;
      } catch {
        errorBody = null;
      }
      throw mapFirestoreHttpError(response.status, errorBody);
    }

    const commitData = (await response.json()) as FirestoreCommitResponse;
    const serverCreatedAt =
      commitData.writeResults?.[0]?.updateTime ||
      commitData.commitTime ||
      new Date().toISOString();

    return {
      id: record.id,
      patientId: record.patientId,
      description: record.description,
      severity: record.severity,
      timestamp: new Date(record.timestamp).toISOString(),
      createdAt: new Date(serverCreatedAt).toISOString(),
    };
  }

  async listSymptomLogsByPatient(patientId: string, idToken: string): Promise<SymptomLog[]> {
    const { baseUrl } = this.getDocumentsBaseUrl();
    const byId = new Map<string, SymptomLog>();

    let cursorDocName: string | null = null;
    let pageCount = 0;

    while (true) {
      if (pageCount >= this.maxPages) {
        throw new RepositoryError(
          'Patient symptom history exceeded maximum pagination safety ceiling; contact support for archival export.',
          500,
          'PAGINATION_LIMIT_EXCEEDED',
        );
      }
      pageCount += 1;

      const structuredQuery: Record<string, unknown> = {
        from: [{ collectionId: 'symptomLogs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'patientId' },
            op: 'EQUAL',
            value: { stringValue: patientId },
          },
        },
        // Ordering by __name__ uses Firestore's automatic single-field index (no composite index needed)
        // and provides a deterministic cursor for complete pagination beyond 500 records.
        orderBy: [
          {
            field: { fieldPath: '__name__' },
            direction: 'ASCENDING',
          },
        ],
        limit: this.pageSize,
      };

      if (cursorDocName) {
        structuredQuery.startAt = {
          values: [{ referenceValue: cursorDocName }],
          before: false, // Exclusive cursor (equivalent to startAfter)
        };
      }

      let response: Response;
      try {
        response = await this.fetchImpl(`${baseUrl}:runQuery`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ structuredQuery }),
        });
      } catch {
        throw new RepositoryError(
          'Unable to reach Cloud Firestore. Please check your network connection and retry.',
          503,
          'DATABASE_UNREACHABLE',
        );
      }

      if (!response.ok) {
        let errorBody: FirestoreErrorBody | null = null;
        try {
          errorBody = (await response.json()) as FirestoreErrorBody;
        } catch {
          errorBody = null;
        }
        throw mapFirestoreHttpError(response.status, errorBody);
      }

      const rows = (await response.json()) as FirestoreRunQueryRow[];
      const documentsInPage: FirestoreDocument[] = [];

      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (row.document) {
            documentsInPage.push(row.document);
          }
        }
      }

      for (const doc of documentsInPage) {
        const parsed = parseFirestoreDocument(doc);
        if (parsed && parsed.patientId === patientId) {
          byId.set(parsed.id, parsed);
        }
      }

      // If fewer than pageSize documents were returned, we have reached the end of the collection.
      if (documentsInPage.length < this.pageSize) {
        break;
      }

      const lastDocName = documentsInPage[documentsInPage.length - 1]?.name ?? null;
      if (!lastDocName || lastDocName === cursorDocName) {
        // Guard against malformed responses lacking document resource names
        throw new RepositoryError(
          'Firestore pagination cursor stalled while retrieving patient symptom logs.',
          500,
          'PAGINATION_CURSOR_ERROR',
        );
      }
      cursorDocName = lastDocName;
    }

    return sortSymptomsAscending(Array.from(byId.values()));
  }
}
