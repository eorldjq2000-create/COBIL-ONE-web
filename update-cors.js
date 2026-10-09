// 실행: R2_* 환경변수를 넣고 node update-cors.js (키를 이 파일에 쓰지 말 것)
if (!process.env.R2_ACCOUNT_ID || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
  console.error("R2_ACCOUNT_ID·R2_ACCESS_KEY_ID·R2_SECRET_ACCESS_KEY 환경변수 필요");
  process.exit(1);
}

const { S3Client, PutBucketCorsCommand } = require("@aws-sdk/client-s3");
const client = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});
async function setCors() {
  try {
    await client.send(new PutBucketCorsCommand({
      Bucket: process.env.R2_BUCKET_NAME || "cobilone-assets",
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedHeaders: ["*"],
            AllowedMethods: ["GET", "PUT", "POST", "DELETE", "HEAD"],
            AllowedOrigins: ["https://cobilone.cobil.kr", "http://localhost:3000"],
            ExposeHeaders: []
          }
        ]
      }
    }));
    console.log("CORS updated successfully!");
  } catch (e) {
    console.error("Error updating CORS:", e);
  }
}
setCors();
