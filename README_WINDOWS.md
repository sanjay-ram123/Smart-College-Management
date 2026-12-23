# Smart College Management System — Windows Setup Guide

## Option A: Run the Full Live Application (React + Express + SQLite)

1. Install **Node.js 22 LTS** on Windows from https://nodejs.org
2. Open Command Prompt (`cmd`) or PowerShell inside the project folder.
3. Install packages:
   ```cmd
   npm install
   ```
4. Start the application (automatically creates and seeds `data\college.db` on first launch):
   ```cmd
   npm run dev
   ```
5. Open your browser at: `http://localhost:3000`

---

## Option B: Run the Python Flask Reference Backend

1. Install **Python 3.11+** from https://python.org (check **"Add Python to PATH"**).
2. Create and activate a virtual environment:
   ```cmd
   cd python_backend
   python -m venv venv
   venv\Scripts\activate
   ```
3. Install Python dependencies:
   ```cmd
   pip install -r requirements.txt
   ```
4. Start the Flask API server:
   ```cmd
   python app.py
   ```
   The Flask server runs at `http://127.0.0.1:5000`.

> Note: When migrating accounts directly into the Flask backend, generate password hashes with `werkzeug.security.generate_password_hash` (PBKDF2/scrypt). The live Node server uses `crypto.scryptSync`.

---

## Database Setup & MySQL Migration

- **SQLite (Default)**: Auto-created at `data/college.db` with all 12 tables and fictional demo records.
- **MySQL 8.0+ Migration**: Run the provided schema script in MySQL Workbench or CLI:
  ```cmd
  mysql -u root -p smart_college < database\mysql_schema.sql
  ```

---

## Fictional Demo Accounts

| Role | Username / Email | Password |
| :--- | :--- | :--- |
| HOD (CSE) | `hod.cse@iasa.edu.in` | `Hod@2026` |
| Faculty | `david.chen@iasa.edu.in` | `Faculty@2026` |
| Student A (Paid) | `cs2401` | `Student@2026` |
| Student B (Partial Due) | `cs2402` | `Student@2026` |
| Administrative Office | `ao.office@iasa.edu.in` | `Admin@2026` |
| Placement Officer | `placement@iasa.edu.in` | `Place@2026` |
