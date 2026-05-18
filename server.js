const express = require("express");
const { Pool } = require("pg");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const multer = require("multer");

const app = express();
app.use(express.json());

// Database Connection via environment variables
const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: 5432,
  ssl: { rejectUnauthorized: false },
});

// S3 Storage Engine Configuration
const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });
const upload = multer({ storage: multer.memoryStorage() });
const BUCKET_NAME = "team-report-storage";

// ALB Target Group Health Check
app.get("/", (req, res) => res.status(200).send("API Operational"));

// --- EMPLOYEE APIs ---
app.post("/employees", async (req, res) => {
  const { name, email } = req.body;
  try {
    const result = await pool.query(
      "INSERT INTO employees (name, email) VALUES ($1, $2) RETURNING *",
      [name, email],
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/employees", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM employees");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- TEAM APIs ---
app.post("/teams", async (req, res) => {
  const { team_name } = req.body;
  try {
    const result = await pool.query(
      "INSERT INTO teams (team_name) VALUES ($1) RETURNING *",
      [team_name],
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/teams", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM teams");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- JUNCTION TABLE MAPPING APIs ---
app.post("/teams/:teamId/employees/:employeeId", async (req, res) => {
  const { teamId, employeeId } = req.params;
  try {
    await pool.query(
      "INSERT INTO employee_teams (employee_id, team_id) VALUES ($1, $2)",
      [employeeId, teamId],
    );
    res.status(200).json({ message: "Employee successfully mapped to team." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/teams/:teamId/employees", async (req, res) => {
  const { teamId } = req.params;
  try {
    const result = await pool.query(
      `SELECT e.id, e.name, e.email FROM employees e 
             JOIN employee_teams et ON e.id = et.employee_id 
             WHERE et.team_id = $1`,
      [teamId],
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/employees/:employeeId/teams", async (req, res) => {
  const { employeeId } = req.params;
  try {
    const result = await pool.query(
      `SELECT t.id, t.team_name FROM teams t 
             JOIN employee_teams et ON t.id = et.team_id 
             WHERE et.employee_id = $1`,
      [employeeId],
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- REPORT UPLOAD & FETCH APIs ---
app.post("/upload-report", upload.single("report"), async (req, res) => {
  const { team_id, uploaded_by } = req.body;
  const file = req.file;
  if (!file) return res.status(400).json({ error: "No file provided" });

  // Enforces /team-X/pending/ folder convention layout dynamically
  const s3Key = `team-${team_id}/pending/${Date.now()}_${file.originalname}`;

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: s3Key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    const result = await pool.query(
      `INSERT INTO reports (team_id, uploaded_by, file_name, s3_key, status) 
             VALUES ($1, $2, $3, $4, 'pending') RETURNING *`,
      [team_id, uploaded_by, file.originalname, s3Key],
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/reports", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM reports");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/teams/:teamId/reports", async (req, res) => {
  const { teamId } = req.params;
  try {
    const result = await pool.query(
      "SELECT * FROM reports WHERE team_id = $1",
      [teamId],
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = 3000;
app.listen(PORT, () => console.log(`Backend API live on port ${PORT}`));
