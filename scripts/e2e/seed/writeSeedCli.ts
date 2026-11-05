import { writeSeed, type WriteSeedDeps } from './writeSeed';
import { getAdminDb } from '@/lib/firebase-admin';

export function extractProjectId(argv: string[] = process.argv): string {
  for (const arg of argv) {
    if (arg.startsWith('--project=')) {
      return arg.split('=')[1].trim();
    }
  }
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    ''
  );
}

export function assertDemoProjectId(projectId: string): void {
  if (!projectId || !projectId.toLowerCase().startsWith('demo-')) {
    throw new Error(
      `CRITICAL_SAFETY_VIOLATION: Refusing to seed non-demo project "${projectId}". Project ID must start with "demo-".`
    );
  }
}

export async function runWriteSeedCli(options?: {
  projectId?: string;
  deps?: WriteSeedDeps;
}) {
  const cliProjectId = options?.projectId ?? extractProjectId();
  if (cliProjectId) {
    assertDemoProjectId(cliProjectId);
  }

  let db = options?.deps?.db;
  if (!db) {
    try {
      db = getAdminDb();
    } catch {
      // If db cannot be initialized in test env, continue
    }
  }

  const dbProjectId = db?.projectId || (db as any)?._projectId;
  if (dbProjectId) {
    assertDemoProjectId(dbProjectId);
  } else if (!cliProjectId) {
    assertDemoProjectId('');
  }

  const effectiveProjectId = dbProjectId || cliProjectId;
  console.log(`[writeSeedCli] Starting seed for demo project: ${effectiveProjectId}...`);
  const depsToPass = options?.deps ? { ...options.deps, db: db || options.deps.db } : (db ? { db } : undefined);
  const result = await writeSeed(undefined, depsToPass);
  console.log(`[writeSeedCli] Successfully seeded company: ${result.companyCode}`);
  return result;
}

async function main() {
  try {
    await runWriteSeedCli();
  } catch (err: any) {
    console.error('[writeSeedCli] Seed failed:', err?.message || err);
    process.exit(1);
  }
}

const isDirectRun = Boolean(
  typeof process !== 'undefined' &&
  process.argv &&
  process.argv[1] &&
  (process.argv[1].endsWith('writeSeedCli.ts') || process.argv[1].endsWith('writeSeedCli.js') || process.argv[1].endsWith('writeSeedCli.mjs'))
);

if (isDirectRun) {
  main();
}
