import fs from 'node:fs';
import path from 'node:path';

export interface FirebaseServerConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

interface AppletFirebaseJson {
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseServerConfig | null = null;

export function loadFirebaseServerConfig(): FirebaseServerConfig {
  if (cachedConfig) return cachedConfig;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  let fileConfig: AppletFirebaseJson = {};

  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    fileConfig = JSON.parse(raw) as AppletFirebaseJson;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || fileConfig.projectId || '').trim();
  const firestoreDatabaseId = (
    process.env.FIRESTORE_DATABASE_ID ||
    fileConfig.firestoreDatabaseId ||
    '(default)'
  ).trim();

  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error(
      'Firebase projectId is not configured. Run Firebase setup or set FIREBASE_PROJECT_ID.',
    );
  }

  cachedConfig = {
    projectId,
    firestoreDatabaseId: firestoreDatabaseId || '(default)',
  };
  return cachedConfig;
}
