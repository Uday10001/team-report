const { Client } = require("pg");
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");

const s3 = new S3Client({ region: process.env.AWS_REGION });
const BUCKET_NAME = "team-report-storage";

exports.handler = async (event) => {
  const db = new Client({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: 5432,
    ssl: { rejectUnauthorized: false },
  });

  await db.connect();

  try {
    // Fetch all current pending records from Postgres
    const res = await db.query(
      "SELECT * FROM reports WHERE status = 'pending'",
    );
    const pendingReports = res.rows;

    for (const report of pendingReports) {
      try {
        // Fetch report payload raw body contents from S3
        const s3Object = await s3.send(
          new GetObjectCommand({
            Bucket: BUCKET_NAME,
            Key: report.s3_key,
          }),
        );

        const fileContent = await s3Object.Body.transformToString();

        // Core Task Rule: Calculate total row lines inside document
        const lineCount = fileContent
          .split("\n")
          .filter((line) => line.trim() !== "").length;
        console.log(
          `Processing file ID ${report.id} (${report.file_name}): Calculated lines = ${lineCount}`,
        );

        // Map target paths from /pending to /processed folder
        const processedKey = report.s3_key.replace("/pending/", "/processed/");

        // Copy object over into destination key path
        await s3.send(
          new PutObjectCommand({
            Bucket: BUCKET_NAME,
            Key: processedKey,
            Body: fileContent,
          }),
        );

        // Delete old temporary pending file asset trace
        await s3.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: report.s3_key,
          }),
        );

        // Record processed completion timestamp status changes to RDS
        await db.query(
          "UPDATE reports SET status = 'processed', s3_key = $1, processed_at = NOW() WHERE id = $2",
          [processedKey, report.id],
        );
      } catch (fileErr) {
        console.error(
          `Error executing processing matrix on record ${report.id}:`,
          fileErr,
        );
      }
    }
  } finally {
    // Safe connection termination loop cleanup
    await db.end();
  }

  return { message: "Cron batch pipeline sequence ran successfully." };
};
