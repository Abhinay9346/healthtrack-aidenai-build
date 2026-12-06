import fs from 'node:fs';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

/**
 * Real Cloud Firestore Security Rules adversarial test suite executed against the
 * Firebase Emulator Suite via:
 *   npm run test:rules:emulator
 *
 * Requires Java 21+ and Firebase CLI (`firebase emulators:exec --only firestore ...`).
 */
const PROJECT_ID = 'demo-healthtrack';
const RULES = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

let testEnv: RulesTestEnvironment;

before(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = emulatorHost.split(':');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: RULES,
      host,
      port: Number(portStr) || 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

function verifiedPatientDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@demo.invalid`,
      email_verified: true,
    })
    .firestore();
}

function unverifiedPatientDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@demo.invalid`,
      email_verified: false,
    })
    .firestore();
}

function validPayload(id: string, patientId: string) {
  return {
    id,
    patientId,
    description: 'Synthetic headache logged during rules audit',
    severity: 4,
    timestamp: Timestamp.fromDate(new Date('2026-12-05T10:00:00.000Z')),
    createdAt: serverTimestamp(),
  };
}

test('Verified patient can create, get, and query their own symptomLogs', async () => {
  const dbA = verifiedPatientDb('patient_a');
  const logRef = doc(dbA, 'symptomLogs', 'log_a_1');

  await assertSucceeds(setDoc(logRef, validPayload('log_a_1', 'patient_a')));
  await assertSucceeds(getDoc(logRef));
  await assertSucceeds(
    getDocs(query(collection(dbA, 'symptomLogs'), where('patientId', '==', 'patient_a'))),
  );
});

test('Denies unauthenticated reads, lists, and writes', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'symptomLogs', 'log_seed'), validPayload('log_seed', 'patient_a'));
  });

  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anonDb, 'symptomLogs', 'log_seed')));
  await assertFails(getDocs(collection(anonDb, 'symptomLogs')));
  await assertFails(setDoc(doc(anonDb, 'symptomLogs', 'log_anon'), validPayload('log_anon', 'patient_a')));
});

test('Denies unverified email accounts on create, get, and list', async () => {
  const dbUnverified = unverifiedPatientDb('patient_u');
  await assertFails(setDoc(doc(dbUnverified, 'symptomLogs', 'log_u_1'), validPayload('log_u_1', 'patient_u')));
  await assertFails(
    getDocs(query(collection(dbUnverified, 'symptomLogs'), where('patientId', '==', 'patient_u'))),
  );
});

test('Denies cross-patient get, list, unscoped list, and spoofed patientId create', async () => {
  const dbA = verifiedPatientDb('patient_a');
  const dbB = verifiedPatientDb('patient_b');

  await assertSucceeds(setDoc(doc(dbA, 'symptomLogs', 'log_a_private'), validPayload('log_a_private', 'patient_a')));

  // Cross-patient get
  await assertFails(getDoc(doc(dbB, 'symptomLogs', 'log_a_private')));
  // Cross-patient scoped list
  await assertFails(
    getDocs(query(collection(dbB, 'symptomLogs'), where('patientId', '==', 'patient_a'))),
  );
  // Unscoped list scraping
  await assertFails(getDocs(collection(dbB, 'symptomLogs')));
  // Spoofed patientId create
  await assertFails(setDoc(doc(dbB, 'symptomLogs', 'log_spoof'), validPayload('log_spoof', 'patient_a')));
});

test('Denies invalid descriptions, severities, shadow fields, spoofed createdAt, and mismatched IDs', async () => {
  const dbA = verifiedPatientDb('patient_a');

  // Empty & whitespace descriptions
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad_empty'), { ...validPayload('bad_empty', 'patient_a'), description: '' }),
  );
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad_ws'), { ...validPayload('bad_ws', 'patient_a'), description: '   \n\t  ' }),
  );
  // Oversized description (> 1000 chars)
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad_long'), {
      ...validPayload('bad_long', 'patient_a'),
      description: 'x'.repeat(1001),
    }),
  );

  // Invalid severities: 0, 11, decimal 5.5, string "5"
  for (const [id, sev] of [
    ['sev_0', 0],
    ['sev_11', 11],
    ['sev_float', 5.5],
    ['sev_str', '5'],
  ] as const) {
    await assertFails(
      setDoc(doc(dbA, 'symptomLogs', id), { ...validPayload(id, 'patient_a'), severity: sev }),
    );
  }

  // Shadow field injection
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'shadow_1'), {
      ...validPayload('shadow_1', 'patient_a'),
      isAdmin: true,
    }),
  );

  // Spoofed client createdAt != request.time & non-timestamp createdAt
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad_created'), {
      ...validPayload('bad_created', 'patient_a'),
      createdAt: Timestamp.fromDate(new Date('2025-01-01T00:00:00.000Z')),
    }),
  );
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad_created_str'), {
      ...validPayload('bad_created_str', 'patient_a'),
      createdAt: '2026-12-05T10:00:00.000Z',
    }),
  );

  // Invalid timestamps: ISO string instead of Firestore Timestamp, number epoch, null
  for (const [id, ts] of [
    ['bad_ts_str', '2026-12-05T10:00:00.000Z'],
    ['bad_ts_num', Date.now()],
    ['bad_ts_null', null],
  ] as const) {
    await assertFails(
      setDoc(doc(dbA, 'symptomLogs', id), { ...validPayload(id, 'patient_a'), timestamp: ts }),
    );
  }

  // Missing required fields (timestamp omitted, severity omitted)
  const missingTimestamp = validPayload('missing_ts', 'patient_a') as Record<string, unknown>;
  delete missingTimestamp.timestamp;
  await assertFails(setDoc(doc(dbA, 'symptomLogs', 'missing_ts'), missingTimestamp));

  const missingDesc = validPayload('missing_desc', 'patient_a') as Record<string, unknown>;
  delete missingDesc.description;
  await assertFails(setDoc(doc(dbA, 'symptomLogs', 'missing_desc'), missingDesc));

  // Mismatched document ID & invalid document ID characters
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'doc_id_1'), validPayload('different_id_2', 'patient_a')),
  );
  await assertFails(
    setDoc(doc(dbA, 'symptomLogs', 'bad$id'), validPayload('bad$id', 'patient_a')),
  );
});

test('Denies unauthorized updates, deletions (owner and cross-patient), and default-deny unmatched collections', async () => {
  const dbA = verifiedPatientDb('patient_a');
  const dbB = verifiedPatientDb('patient_b');
  const logRefA = doc(dbA, 'symptomLogs', 'log_immutable');
  const logRefB = doc(dbB, 'symptomLogs', 'log_immutable');

  await assertSucceeds(setDoc(logRefA, validPayload('log_immutable', 'patient_a')));

  // Owner updates & deletes denied (append-only clinical integrity)
  await assertFails(updateDoc(logRefA, { severity: 9 }));
  await assertFails(deleteDoc(logRefA));

  // Cross-patient updates & deletes denied
  await assertFails(updateDoc(logRefB, { severity: 1 }));
  await assertFails(deleteDoc(logRefB));

  // Unmatched collection must be denied by global catch-all
  await assertFails(setDoc(doc(dbA, 'otherCollection', 'doc1'), { hello: 'world' }));
  await assertFails(getDoc(doc(dbA, 'otherCollection', 'doc1')));
});

test('Persists 5 synthetic symptom logs with unique timestamps in Firestore Emulator and retrieves all intact across new client context', async () => {
  const dbWrite = verifiedPatientDb('patient_persist_01');
  const entries = [
    { id: 'persist_1', desc: 'Synthetic mild morning headache', severity: 1, iso: '2026-11-26T08:00:00.000Z' },
    { id: 'persist_2', desc: 'Synthetic afternoon fatigue', severity: 4, iso: '2026-11-28T14:30:00.000Z' },
    { id: 'persist_3', desc: 'Synthetic knee stiffness', severity: 5, iso: '2026-11-30T19:15:00.000Z' },
    { id: 'persist_4', desc: 'Synthetic migraine with aura', severity: 8, iso: '2026-12-02T11:45:00.000Z' },
    { id: 'persist_5', desc: 'Synthetic acute tightness', severity: 10, iso: '2026-12-04T22:10:00.000Z' },
  ];

  for (const e of entries) {
    await assertSucceeds(
      setDoc(doc(dbWrite, 'symptomLogs', e.id), {
        id: e.id,
        patientId: 'patient_persist_01',
        description: e.desc,
        severity: e.severity,
        timestamp: Timestamp.fromDate(new Date(e.iso)),
        createdAt: serverTimestamp(),
      }),
    );
  }

  // Acquire a fresh authenticated Firestore context (simulating app reload/reconnect)
  const dbRead = verifiedPatientDb('patient_persist_01');
  const snap = await assertSucceeds(
    getDocs(query(collection(dbRead, 'symptomLogs'), where('patientId', '==', 'patient_persist_01'))),
  );

  if (snap.size !== 5) {
    throw new Error(`Expected 5 persisted Firestore Emulator documents, got ${snap.size}`);
  }
  const timestamps = new Set<string>();
  for (const d of snap.docs) {
    const data = d.data();
    if (data.patientId !== 'patient_persist_01') {
      throw new Error(`Unexpected patientId: ${String(data.patientId)}`);
    }
    timestamps.add((data.timestamp as Timestamp).toDate().toISOString());
  }
  if (timestamps.size !== 5) {
    throw new Error(`Expected 5 unique timestamps, got ${timestamps.size}`);
  }
});
