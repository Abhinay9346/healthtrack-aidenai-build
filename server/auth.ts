import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { loadFirebaseServerConfig } from './config';

export interface VerifiedIdentity {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export class AuthVerificationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'AuthVerificationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AuthVerifier {
  verifyIdToken(token: string): Promise<VerifiedIdentity>;
}

export type RawTokenVerifyFn = (token: string) => Promise<Partial<DecodedIdToken>>;

function getFirebaseAdminAuth() {
  const { projectId } = loadFirebaseServerConfig();
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

/**
 * Factory for Firebase ID token verification.
 *
 * NOTE ON REVOCATION: We intentionally call `verifyIdToken(token)` without `checkRevoked: true`.
 * Passing `checkRevoked: true` calls the Firebase Auth backend and requires the
 * `roles/firebaseauth.viewer` IAM role, which is unavailable on Google-hosted (Starter Tier)
 * Firebase projects. Cryptographic signature, issuer, audience, and expiration checks still
 * execute locally against Google's public x509 certificates without IAM.
 */
export function createFirebaseAuthVerifier(verifyFn?: RawTokenVerifyFn): AuthVerifier {
  const verify = verifyFn ?? ((token: string) => getFirebaseAdminAuth().verifyIdToken(token));

  return {
    async verifyIdToken(token: string): Promise<VerifiedIdentity> {
      const trimmed = token.trim();
      if (!trimmed) {
        throw new AuthVerificationError(
          'Authentication token is empty.',
          401,
          'AUTH_MISSING',
        );
      }

      try {
        const decoded = await verify(trimmed);
        if (!decoded.uid || typeof decoded.uid !== 'string') {
          throw new AuthVerificationError(
            'Authentication token is missing a valid user identifier.',
            401,
            'AUTH_INVALID',
          );
        }
        return {
          uid: decoded.uid,
          email: typeof decoded.email === 'string' ? decoded.email : undefined,
          emailVerified: decoded.email_verified === true,
        };
      } catch (err) {
        if (err instanceof AuthVerificationError) {
          throw err;
        }
        const errObj = err as { code?: string; message?: string };
        if (errObj?.code === 'auth/id-token-expired') {
          throw new AuthVerificationError(
            'Your authentication session has expired. Please sign in again.',
            401,
            'AUTH_EXPIRED',
          );
        }
        if (errObj?.code === 'auth/id-token-revoked') {
          throw new AuthVerificationError(
            'Your authentication session has been revoked. Please sign in again.',
            401,
            'AUTH_REVOKED',
          );
        }
        if (errObj?.code === 'auth/argument-error' || errObj?.code === 'auth/invalid-id-token') {
          throw new AuthVerificationError(
            'Invalid authentication token. Please sign in again.',
            401,
            'AUTH_INVALID',
          );
        }
        throw new AuthVerificationError(
          'Unable to verify authentication credentials.',
          401,
          'AUTH_VERIFICATION_FAILED',
        );
      }
    },
  };
}

/**
 * Default production Firebase ID token verifier.
 */
export const firebaseAuthVerifier: AuthVerifier = createFirebaseAuthVerifier();

/**
 * Extracts a Bearer token from the Authorization header.
 */
export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
  return match ? match[1] : null;
}
