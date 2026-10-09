export interface ProofSaveOptions {
  preconditionOpts?: { ifGenerationMatch?: string | number };
  metadata?: { contentType?: string; metadata?: Record<string, string> };
  resumable?: boolean;
}
export interface ProofDeleteOptions {
  ifGenerationMatch?: string | number;
}
export interface ProofFileMetadata {
  generation?: string | number;
  metadata?: Record<string, string>;
}
export interface ProofFile {
  save(buf: Buffer, opts: ProofSaveOptions): Promise<unknown>;
  delete(opts?: ProofDeleteOptions): Promise<unknown>;
  getMetadata(): Promise<[ProofFileMetadata]>;
}
export interface ProofBucket {
  file(path: string): ProofFile;
}
export class ProofPathError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'ProofPathError';
    this.code = code;
  }
}
export class ProofObjectConflictError extends Error {
  readonly code = 'PROOF_OBJECT_CONFLICT';
  constructor(message = 'PROOF_OBJECT_CONFLICT') {
    super(message);
    this.name = 'ProofObjectConflictError';
  }
}
const SEGMENT_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_SHA_REGEX = /^[0-9a-fA-F]{16,64}$/;

export interface BuildProofPathsParams {
  cc: string;
  sheetId: string;
  shipmentId: string;
  clientReqId: string;
  photoSha256: string;
  signatureSha256?: string;
}
export interface ProofPaths {
  photo_path: string;
  signature_path?: string;
}

export function buildProofPaths(params: BuildProofPathsParams): ProofPaths {
  const { cc, sheetId, shipmentId, clientReqId, photoSha256, signatureSha256 } = params;
  for (const [key, val] of Object.entries({ cc, sheetId, shipmentId, clientReqId })) {
    if (typeof val !== 'string' || !SEGMENT_REGEX.test(val)) {
      throw new ProofPathError('INVALID_SEGMENT', `Invalid path segment for ${key}`);
    }
  }
  if (typeof photoSha256 !== 'string' || !HEX_SHA_REGEX.test(photoSha256)) {
    throw new ProofPathError('INVALID_SHA', 'Invalid photoSha256');
  }
  const basePath = `companies/${cc}/delivery-proofs/${sheetId}/${shipmentId}`;
  const photo_path = `${basePath}/${clientReqId}-${photoSha256.slice(0, 16).toLowerCase()}.jpg`;
  if (signatureSha256 !== undefined) {
    if (typeof signatureSha256 !== 'string' || !HEX_SHA_REGEX.test(signatureSha256)) {
      throw new ProofPathError('INVALID_SHA', 'Invalid signatureSha256');
    }
    const signature_path = `${basePath}/${clientReqId}-${signatureSha256.slice(0, 16).toLowerCase()}.png`;
    return { photo_path, signature_path };
  }
  return { photo_path };
}

export function assertProofPath(cc: string, path: string): void {
  if (typeof cc !== 'string' || typeof path !== 'string') {
    throw new ProofPathError('PROOF_PATH_MISMATCH', 'Invalid arguments');
  }
  const prefix = `companies/${cc}/delivery-proofs/`;
  if (!path.startsWith(prefix) || path.includes('..') || path.includes('//')) {
    throw new ProofPathError('PROOF_PATH_MISMATCH', 'Path violates isolation rules');
  }
}

export type ProofReservationResult = 'NEW' | 'SAME' | 'CONFLICT';
export interface ProofReservationInput {
  client_req_id?: string;
  clientReqId?: string;
  payload_hash: string;
  payloadHash?: string;
}
export interface ExistingProofReservation {
  client_req_id?: string;
  clientReqId?: string;
  payload_hash?: string;
  payloadHash?: string;
  state?: string;
}

export function evaluateProofReservation(
  existing: ExistingProofReservation | null | undefined,
  incoming: ProofReservationInput,
): ProofReservationResult {
  if (!existing) return 'NEW';
  const inHash = incoming.payload_hash ?? incoming.payloadHash;
  const exHash = existing.payload_hash ?? existing.payloadHash;
  const inKey = incoming.client_req_id ?? incoming.clientReqId;
  const exKey = existing.client_req_id ?? existing.clientReqId;
  if (exKey && inKey && exKey !== inKey) return 'CONFLICT';
  return exHash === inHash ? 'SAME' : 'CONFLICT';
}

export interface CreatedProofItem {
  path: string;
  generation: string | number;
}
export interface CleanupFailure {
  path: string;
  error: unknown;
}
export interface CleanupResult {
  success: boolean;
  failures: CleanupFailure[];
}

export async function cleanupCreated(
  bucket: ProofBucket,
  created: CreatedProofItem[],
): Promise<CleanupResult> {
  const failures: CleanupFailure[] = [];
  for (const item of created) {
    try {
      await bucket.file(item.path).delete({ ifGenerationMatch: item.generation });
    } catch (err) {
      failures.push({ path: item.path, error: err });
    }
  }
  return { success: failures.length === 0, failures };
}

export interface UploadProofItem {
  path: string;
  buf: Buffer;
  sha256: string;
  clientReqId: string;
  contentType: string;
}
export interface UploadProofResult {
  created: CreatedProofItem[];
}

function isPreconditionFailed(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; status?: unknown; statusCode?: unknown };
  return e.code === 412 || e.code === '412' || e.status === 412 || e.statusCode === 412;
}

export async function uploadProofFiles(
  bucket: ProofBucket,
  items: UploadProofItem[],
): Promise<UploadProofResult> {
  const created: CreatedProofItem[] = [];
  for (const item of items) {
    const file = bucket.file(item.path);
    try {
      const saveRes = await file.save(item.buf, {
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: item.contentType, metadata: { sha256: item.sha256, client_req_id: item.clientReqId } },
        resumable: false,
      });
      let gen: string | number | undefined = (saveRes as { generation?: string | number } | undefined)?.generation;
      if (gen === undefined) {
        const [meta] = await file.getMetadata();
        gen = meta?.generation;
      }
      created.push({ path: item.path, generation: gen ?? 1 });
    } catch (err) {
      if (isPreconditionFailed(err)) {
        const [meta] = await file.getMetadata();
        if (meta?.metadata?.sha256 === item.sha256) continue;
        await cleanupCreated(bucket, created);
        throw new ProofObjectConflictError('PROOF_OBJECT_CONFLICT');
      }
      await cleanupCreated(bucket, created);
      throw err;
    }
  }
  return { created };
}
