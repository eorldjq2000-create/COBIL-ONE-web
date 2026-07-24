const { S3Client, PutBucketCorsCommand } = require("@aws-sdk/client-s3");
const client = new S3Client({
  region: "auto",
  endpoint: "https://ce9d1b573a2f4be8c1d9d383d6bccd9f.r2.cloudflarestorage.com",
  credentials: {
    accessKeyId: "a4ba16638ba809e3859091534b0bff9e",
    secretAccessKey: "3547ed33ecf10de0c63ce6d3026eb08699b1d02d17d1caf6ea2902557d883872"
  }
});
async function setCors() {
  try {
    await client.send(new PutBucketCorsCommand({
      Bucket: "cobilone-assets",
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
