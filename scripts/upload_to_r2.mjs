import { S3Client, PutObjectCommand, CreateBucketCommand, ListBucketsCommand } from "@aws-sdk/client-s3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const accountId = "ce9d1b573a2f4be8c1d9d383d6bccd9f";
const accessKeyId = "0534f150296d1e5d9f0be5357cc367aa";
const secretAccessKey = "60bf5b9152d76d53e6e79e1d6a3aebc7ecfcbffe71b97337df6cd74a7717c0ff";

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: accessKeyId,
    secretAccessKey: secretAccessKey,
  },
});

const BUCKET_NAME = "cobilone-assets";

async function uploadFile(bucket, key, filePath) {
  const fileStream = fs.createReadStream(filePath);
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: fileStream,
    ContentType: "video/mp4",
  });

  try {
    await s3.send(command);
    console.log(`Successfully uploaded ${key} to ${bucket}`);
  } catch (err) {
    console.error(`Error uploading ${key}:`, err);
  }
}

async function main() {
  try {
    // Check if bucket exists, if not create it
    const { Buckets } = await s3.send(new ListBucketsCommand({}));
    const bucketExists = Buckets.some(b => b.Name === BUCKET_NAME);
    
    if (!bucketExists) {
      console.log(`Creating bucket ${BUCKET_NAME}...`);
      await s3.send(new CreateBucketCommand({ Bucket: BUCKET_NAME }));
    }

    const publicDir = path.join(__dirname, '..', 'public', 'images');
    const files = [
      "City_skyline_above_lake_ocean_202607211812.mp4",
      "Employees_working_in_modern_office_202607211736.mp4"
    ];

    for (const file of files) {
      console.log(`Uploading ${file}...`);
      await uploadFile(BUCKET_NAME, `videos/${file}`, path.join(publicDir, file));
    }
    console.log("All uploads complete!");
  } catch (err) {
    console.error("Error:", err);
  }
}

main();
