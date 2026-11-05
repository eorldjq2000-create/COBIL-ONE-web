import { writeSeed, type WriteSeedDeps } from './writeSeed';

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
  const projectId = options?.projectId ?? extractProjectId();
  assertDemoProjectId(projectId);
  console.log(`[writeSeedCli] Starting seed for demo project: ${projectId}...`);
  const result = await writeSeed(undefined, options?.deps);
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
