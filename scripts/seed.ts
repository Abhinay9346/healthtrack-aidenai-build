import { buildSyntheticPayloads } from '../src/shared/analytics';

/**
 * HealthTrack Synthetic Demo Seeding Script
 *
 * Seeds six synthetic symptom logs with unique UTC timestamps for a single
 * authenticated demo patient via the live server API (POST /api/patients/:patientId/symptoms).
 * Never uses real patient data.
 *
 * Usage:
 *   Preview synthetic payloads without network writes:
 *     npx tsx scripts/seed.ts --dry-run
 *
 *   Seed into Cloud Firestore for an authenticated demo patient:
 *     DEMO_PATIENT_ID="<firebase-uid>" \
 *     DEMO_FIREBASE_ID_TOKEN="<firebase-id-token>" \
 *     API_BASE_URL="http://localhost:3000" \
 *     npx tsx scripts/seed.ts
 */

async function main() {
  const isDryRun = process.argv.includes('--dry-run');
  const baseUrl = (process.env.API_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const patientId = process.env.DEMO_PATIENT_ID?.trim();
  const idToken = process.env.DEMO_FIREBASE_ID_TOKEN?.trim();

  const payloads = buildSyntheticPayloads(new Date());

  if (isDryRun) {
    console.log(`HealthTrack Synthetic Seed Dry Run (${payloads.length} records):`);
    console.log(JSON.stringify(payloads, null, 2));
    return;
  }

  if (!patientId || !idToken) {
    console.error(
      'Missing DEMO_PATIENT_ID or DEMO_FIREBASE_ID_TOKEN.\n' +
        'Set both environment variables for your authenticated demo patient, or run:\n' +
        '  npx tsx scripts/seed.ts --dry-run\n' +
        'Alternatively, sign in to the web app and click "Seed 6 Synthetic Demo Logs".',
    );
    process.exit(1);
  }

  console.log(`Seeding ${payloads.length} synthetic symptom logs for patient ${patientId}...`);

  for (let i = 0; i < payloads.length; i++) {
    const payload = payloads[i];
    const idempotencyKey = `cli_seed_${patientId.slice(0, 12)}_${Date.now()}_${i}`;

    const res = await fetch(`${baseUrl}/api/patients/${encodeURIComponent(patientId)}/symptoms`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json();
    if (!res.ok) {
      console.error(`Failed on entry ${i + 1} (HTTP ${res.status}):`, body);
      process.exit(1);
    }

    console.log(
      `  [${i + 1}/${payloads.length}] Created ${body.data.id} | severity=${body.data.severity} | ${body.data.timestamp}`,
    );
  }

  console.log('Synthetic demo seeding completed successfully.');
}

main().catch((err) => {
  console.error('Seed script failed:', err);
  process.exit(1);
});
