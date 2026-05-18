-- ==========================================
-- 1. DATABASE SCHEMA (TABLES & RELATIONSHIPS)
-- ==========================================

CREATE TABLE employees (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL
);

CREATE TABLE teams (
    id SERIAL PRIMARY KEY,
    team_name VARCHAR(100) NOT NULL
);

-- Mandatory Junction Table for Many-to-Many Relationship
CREATE TABLE employee_teams (
    employee_id INT REFERENCES employees(id) ON DELETE CASCADE,
    team_id INT REFERENCES teams(id) ON DELETE CASCADE,
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (employee_id, team_id)
);

CREATE TABLE reports (
    id SERIAL PRIMARY KEY,
    team_id INT REFERENCES teams(id) ON DELETE CASCADE,
    uploaded_by INT REFERENCES employees(id) ON DELETE SET NULL,
    file_name VARCHAR(255) NOT NULL,
    s3_key VARCHAR(500) NOT NULL,
    status VARCHAR(50) DEFAULT 'pending',
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP
);

-- ==========================================
-- 2. MANDATORY DEMONSTRATION QUERIES
-- ==========================================

-- JOIN Query: Get all employees in a specific team
SELECT e.name, t.team_name
FROM employees e
JOIN employee_teams et ON e.id = et.employee_id
JOIN teams t ON t.id = et.team_id
WHERE t.id = 1;

-- Reverse JOIN Query: Get all teams for a specific employee
SELECT t.team_name, e.name
FROM teams t
JOIN employee_teams et ON t.id = et.team_id
JOIN employees e ON e.id = et.employee_id
WHERE e.id = 1;

-- Aggregation Query: Find the number of reports uploaded per team
SELECT t.team_name, COUNT(r.id) AS total_reports
FROM teams t
LEFT JOIN reports r ON t.id = r.team_id
GROUP BY t.id, t.team_name;