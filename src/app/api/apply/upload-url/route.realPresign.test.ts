import { describe, it, expect } from 'vitest';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

describe('Real getSignedUrl SigV4 test', () => {
  it('실제 getSignedUrl 로 발급한 URL 은 SignedHeaders 에 content-length 를 포함한다', async () => {
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: 'https://dummy.r2.cloudflarestorage.com',
      credentials: {
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret-at-least-some-chars',
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });

    const command = new PutObjectCommand({
      Bucket: 'cobilone-assets',
      Key: 'public/코빌원/COMP/JOB/cand_resume_file.pdf',
      ContentType: 'application/pdf',
      ContentLength: 300 * 1024,
    });

    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });
    const parsedUrl = new URL(signedUrl);
    const signedHeaders = parsedUrl.searchParams.get('X-Amz-SignedHeaders');

    expect(signedHeaders).toBeDefined();
    expect(signedHeaders).toContain('content-length');
    expect(parsedUrl.searchParams.get('x-amz-checksum-crc32')).toBeNull();
    expect(parsedUrl.searchParams.get('x-amz-sdk-checksum-algorithm')).toBeNull();
    expect(parsedUrl.search).not.toContain('x-amz-checksum-crc32');
    expect(parsedUrl.search).not.toContain('x-amz-sdk-checksum-algorithm');
  });
});
