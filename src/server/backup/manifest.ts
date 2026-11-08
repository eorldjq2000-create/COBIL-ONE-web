import { z } from 'zod';
import type { BackupStore } from './backupStore';

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const schema = z.object({
  runId: z.string().uuid(), objectKey: z.string().min(1), status: z.literal('SUCCESS'),
  sizeBytes: count, checksum: z.string().regex(/^[a-f\d]{64}$/),
  companyId: z.string().uuid().nullable().optional(),
  sourceIdentity: z.object({ database: z.string().min(1), address: z.string().nullable(),
    port: z.number().int().nullable(), systemIdentifier: z.string().regex(/^\d+$/) }),
  tableRowCounts: z.record(z.string(), count).refine((counts) => Object.keys(counts).length > 0),
});

export async function readManifest(store: BackupStore, objectKey: string) {
  try {
    const parsed = schema.parse(JSON.parse(Buffer.from(await store.get(`${objectKey}.manifest.json`)).toString('utf8')));
    if (parsed.objectKey !== objectKey) throw new Error();
    return parsed;
  } catch { throw new Error('A valid source backup manifest is required'); }
}
