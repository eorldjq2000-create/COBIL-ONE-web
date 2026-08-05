import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const s3Client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT || "https://ce9d1b573a2f4be8c1d9d383d6bccd9f.r2.cloudflarestorage.com",
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || "a4ba16638ba809e3859091534b0bff9e",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "3547ed33ecf10de0c63ce6d3026eb08699b1d02d17d1caf6ea2902557d883872",
  },
});

export async function POST(request: Request) {
  try {
    const { fileName, fileType } = await request.json();
    if (!fileName) return NextResponse.json({ error: "fileName is required" }, { status: 400 });

    const key = `uploads/${Date.now()}_${fileName}`;
    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME || "cobilone-assets",
      Key: key,
      ContentType: fileType || "application/octet-stream",
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });
    const publicUrl = `${process.env.R2_PUBLIC_URL || "https://assets.cobil.kr"}/${key}`;

    return NextResponse.json({ success: true, uploadUrl, key, publicUrl });
  } catch (error: any) {
    console.error("[R2_UPLOAD_ERROR]", error);
    return NextResponse.json({ error: error.message || "Upload URL generation failed" }, { status: 500 });
  }
}
