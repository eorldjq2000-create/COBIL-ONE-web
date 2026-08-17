import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { verifyUser } from "@/lib/api-auth";

const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;

if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_ACCOUNT_ID) {
  throw new Error("R2 storage credentials are not configured (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_ACCOUNT_ID)");
}

const s3Client = new S3Client({
  region: "auto",
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (!authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "Company code required" }, { status: 403 });
    }

    const { fileName, fileType } = await request.json();
    if (!fileName) return NextResponse.json({ error: "fileName is required" }, { status: 400 });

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
    console.error("[R2_UPLOAD_ERROR]", error);
    return NextResponse.json({ error: error.message || "Upload URL generation failed" }, { status: 500 });
  }
}
