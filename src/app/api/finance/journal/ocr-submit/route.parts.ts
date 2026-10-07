import { PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '@/lib/r2';

export async function uploadReceiptToR2(
  buffer: Buffer,
  objectKey: string,
  contentType: string
): Promise<void> {
  let s3Retries = 3;
  while (s3Retries > 0) {
    try {
      await r2Client.send(
        new PutObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
          Key: objectKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: contentType || 'image/jpeg',
        })
      );
      break;
    } catch (uploadError: any) {
      s3Retries--;
      if (s3Retries === 0) throw new Error(`R2 Upload failed after retries: ${uploadError.message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
