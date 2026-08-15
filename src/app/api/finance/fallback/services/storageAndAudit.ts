import { db } from '@/lib/firebaseAdmin';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '@/lib/r2';

export async function uploadToR2Storage(
  buffer: Buffer,
  objectKey: string,
  contentType: string
) {
  await r2Client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
      Key: objectKey,
      Body: buffer,
      ContentLength: buffer.length,
      ContentType: contentType || 'application/octet-stream',
    })
  );
}

export async function recordRejectedAuditLog({
  userCompanyCode,
  provider,
  channelType,
  fileName,
  fileSize,
  reason,
  operatorUid,
  timestamp,
}: {
  userCompanyCode: string;
  provider: string;
  channelType: string;
  fileName: string;
  fileSize: number;
  reason: string;
  operatorUid: string;
  timestamp: string;
}) {
  const auditLogsRef = db
    .collection('Companies')
    .doc(userCompanyCode)
    .collection('AuditTrailLogs');
  await auditLogsRef.add({
    event_type: 'FINANCE_FALLBACK_UPLOAD_REJECTED',
    actionType: 'REJECT',
    targetModule: 'FINANCE_FALLBACK',
    provider,
    channelType,
    fileName,
    fileSize,
    reason,
    operator_uid: operatorUid,
    timestamp,
  });
}

export async function recordSuccessAuditLog({
  userCompanyCode,
  hash,
  provider,
  channelType,
  fileName,
  objectKey,
  operatorUid,
  timestamp,
}: {
  userCompanyCode: string;
  hash: string;
  provider: string;
  channelType: string;
  fileName: string;
  objectKey: string;
  operatorUid: string;
  timestamp: string;
}) {
  const auditLogsRef = db
    .collection('Companies')
    .doc(userCompanyCode)
    .collection('AuditTrailLogs');
  await auditLogsRef.add({
    event_type: 'FINANCE_FALLBACK_UPLOAD',
    actionType: 'CREATE',
    targetModule: 'FINANCE_FALLBACK',
    targetId: hash,
    provider,
    channelType,
    fileName,
    fileHash: hash,
    fileObjectKey: objectKey,
    operator_uid: operatorUid,
    timestamp,
    retention_years: 5,
    is_locked: true,
  });
}
