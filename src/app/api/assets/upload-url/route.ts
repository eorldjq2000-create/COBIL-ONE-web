import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { verifyUser } from "@/lib/api-auth";

function getR2Client(): S3Client | null {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const accountId = process.env.R2_ACCOUNT_ID;

  if (!accessKeyId || !secretAccessKey || !accountId) {
    return null;
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (!authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { fileName, fileType } = await request.json();
    if (!fileName) return NextResponse.json({ error: "fileName is required" }, { status: 400 });

    const s3Client = getR2Client();
    if (!s3Client) {
      return NextResponse.json(
        { error: "스토리지 설정이 완료되지 않았습니다. 관리자에게 문의하세요." },
        { status: 503 }
      );
    }

    const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `uploads/${company_code}/${Date.now()}_${sanitizedFileName}`;
    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME || "cobilone-assets",
      Key: key,
      ContentType: fileType || "application/octet-stream",
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });
    const publicUrl = `${process.env.R2_PUBLIC_DOMAIN || "https://assets.cobil.kr"}/${key}`;

    return NextResponse.json({ success: true, uploadUrl, key, publicUrl });
  } catch (error: any) {
    return apiError(error);
  }
}
