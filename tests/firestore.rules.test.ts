import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Verifies that firestore.rules strictly enforces the Phase 0 security_spec.md
 * invariants and remains synchronized with firebase-blueprint.json.
 */
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  entities: {
    SymptomLog: {
      required: string[];
      properties: {
        description: { minLength: number; maxLength: number };
        id: { maxLength: number; pattern: string };
      };
    };
  };
};

test('firestore.rules includes default-deny global catch-all as the first rule block', () => {
  const catchAllIndex = rulesText.indexOf('match /{document=**}');
  const symptomLogsIndex = rulesText.indexOf('match /symptomLogs/{logId}');
  assert.ok(catchAllIndex > -1, 'Global catch-all rule must exist');
  assert.ok(symptomLogsIndex > catchAllIndex, 'Global catch-all must precede collection rules');
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('firestore.rules enforces verified user identity and strict patient isolation on get, list, and create', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /allow get: if isVerified\(\)\s*&& isValidId\(logId\)\s*&& existing\(\)\.patientId == request\.auth\.uid;/);
  assert.match(rulesText, /allow list: if isVerified\(\)\s*&& existing\(\)\.patientId == request\.auth\.uid;/);
  assert.match(rulesText, /allow create: if isVerified\(\)\s*&& isValidId\(logId\)\s*&& isValidSymptomLog\(incoming\(\), logId\);/);
  assert.match(rulesText, /data\.patientId == request\.auth\.uid/);
  assert.match(rulesText, /data\.id == docId/);
});

test('firestore.rules blocks shadow fields, invalid severities, oversized strings, and spoofed server timestamps', () => {
  const requiredFields = blueprint.entities.SymptomLog.required;
  for (const field of requiredFields) {
    assert.ok(rulesText.includes(`'${field}'`), `Expected field '${field}' in rules schema`);
  }
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /data\.severity is int\s*&& data\.severity >= 1\s*&& data\.severity <= 10/);
  assert.match(rulesText, /data\.description\.size\(\) >= 1\s*&& data\.description\.size\(\) <= 1000/);
  assert.match(rulesText, /data\.createdAt == request\.time/);
  assert.match(rulesText, /allow update: if false;/);
  assert.match(rulesText, /allow delete: if false;/);
});
