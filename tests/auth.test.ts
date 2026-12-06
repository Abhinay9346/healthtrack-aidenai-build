import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AuthVerificationError,
  createFirebaseAuthVerifier,
  extractBearerToken,
} from '../server/auth';

test('extractBearerToken extracts Bearer tokens case-insensitively and rejects malformed headers', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer   xyz_123  '), 'xyz_123');
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken('Bearer'), null);
  assert.equal(extractBearerToken(''), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('createFirebaseAuthVerifier returns verified identity for valid decoded token', async () => {
  const verifier = createFirebaseAuthVerifier(async (token) => {
    assert.equal(token, 'valid-jwt');
    return {
      uid: 'uid_patient_42',
      email: 'patient42@demo.invalid',
      email_verified: true,
    };
  });

  const identity = await verifier.verifyIdToken('  valid-jwt  ');
  assert.deepEqual(identity, {
    uid: 'uid_patient_42',
    email: 'patient42@demo.invalid',
    emailVerified: true,
  });
});

test('createFirebaseAuthVerifier sets emailVerified false when claim is missing or false', async () => {
  const verifier = createFirebaseAuthVerifier(async () => ({
    uid: 'uid_unverified',
    email: 'unverified@demo.invalid',
    email_verified: false,
  }));

  const identity = await verifier.verifyIdToken('jwt-unverified');
  assert.equal(identity.uid, 'uid_unverified');
  assert.equal(identity.emailVerified, false);
});

test('createFirebaseAuthVerifier maps empty, missing-uid, expired, revoked, invalid, and generic errors to 401', async () => {
  const emptyVerifier = createFirebaseAuthVerifier(async () => ({ uid: 'should-not-run' }));
  await assert.rejects(
    () => emptyVerifier.verifyIdToken('   '),
    (err: unknown) =>
      err instanceof AuthVerificationError && err.statusCode === 401 && err.code === 'AUTH_MISSING',
  );

  const noUidVerifier = createFirebaseAuthVerifier(async () => ({ email: 'a@b.c' }));
  await assert.rejects(
    () => noUidVerifier.verifyIdToken('token-no-uid'),
    (err: unknown) =>
      err instanceof AuthVerificationError && err.statusCode === 401 && err.code === 'AUTH_INVALID',
  );

  const errorCases: Array<{ firebaseCode: string; expectedCode: string }> = [
    { firebaseCode: 'auth/id-token-expired', expectedCode: 'AUTH_EXPIRED' },
    { firebaseCode: 'auth/id-token-revoked', expectedCode: 'AUTH_REVOKED' },
    { firebaseCode: 'auth/argument-error', expectedCode: 'AUTH_INVALID' },
    { firebaseCode: 'auth/invalid-id-token', expectedCode: 'AUTH_INVALID' },
    { firebaseCode: 'auth/internal-error', expectedCode: 'AUTH_VERIFICATION_FAILED' },
  ];

  for (const tc of errorCases) {
    const verifier = createFirebaseAuthVerifier(async () => {
      throw { code: tc.firebaseCode, message: 'Firebase Auth failure' };
    });

    await assert.rejects(
      () => verifier.verifyIdToken('bad-token'),
      (err: unknown) =>
        err instanceof AuthVerificationError &&
        err.statusCode === 401 &&
        err.code === tc.expectedCode,
      `Expected ${tc.expectedCode} for ${tc.firebaseCode}`,
    );
  }
});
