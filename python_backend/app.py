"""
Smart College Management System - Python Flask Reference Backend
Mirrors the live Node/Express API and connects to the shared SQLite database (data/college.db).
Uses Werkzeug password hashing and parameterized SQL queries for security.
"""
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Flask, g, jsonify, request
from flask_cors import CORS
from werkzeug.security import check_password_hash, generate_password_hash

from db import get_db_connection

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": os.environ.get("ALLOWED_ORIGIN", "http://localhost:3000")}})

SESSION_HOURS = 8
SESSIONS: dict[str, dict] = {}


def require_auth(roles=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            if not auth_header.startswith("Bearer "):
                return jsonify({"error": "Authentication required."}), 401
            token = auth_header[7:].strip()
            digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
            session = SESSIONS.get(digest)
            if not session or session["expires_at"] < datetime.now(timezone.utc):
                SESSIONS.pop(digest, None)
                return jsonify({"error": "Invalid or expired session."}), 401
            if roles and session["user"]["role"] not in roles:
                return jsonify({"error": "Access denied for your role."}), 403
            g.user = session["user"]
            return fn(*args, **kwargs)

        return wrapper

    return decorator


@app.post("/api/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    identifier = str(body.get("identifier", "")).strip().lower()
    password = str(body.get("password", ""))
    selected_role = body.get("role")

    if not identifier or not password:
        return jsonify({"error": "Username/email and password are required."}), 400

    conn = get_db_connection()
    user = conn.execute(
        "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
        (identifier, identifier),
    ).fetchone()
    conn.close()

    if not user or not user["is_active"] or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid credentials."}), 401

    if selected_role and user["role"] != selected_role:
        return jsonify({"error": "Selected role does not match this account."}), 403

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    safe_user = {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "role": user["role"],
        "fullName": user["full_name"],
        "departmentId": user["department_id"],
    }
    SESSIONS[token_hash] = {
        "user": safe_user,
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS),
    }
    return jsonify({"token": raw_token, "user": safe_user})


@app.get("/api/common/holidays")
@require_auth()
def list_holidays():
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM holidays ORDER BY holiday_date ASC").fetchall()
    conn.close()
    return jsonify({"holidays": [dict(r) for r in rows]})


@app.get("/api/student/dashboard")
@require_auth(roles=["student"])
def student_dashboard():
    """Strictly isolates records to the currently authenticated student."""
    conn = get_db_connection()
    profile = conn.execute(
        """
        SELECT st.*, u.full_name, u.email, d.code AS department_code, d.name AS department_name
        FROM students st
        JOIN users u ON u.id = st.user_id
        JOIN departments d ON d.id = st.department_id
        WHERE st.user_id = ?
        """,
        (g.user["id"],),
    ).fetchone()
    if not profile:
        conn.close()
        return jsonify({"error": "Student record not found."}), 404

    fees = conn.execute(
        "SELECT *, (total_fee - amount_paid) AS balance_due FROM fees WHERE student_id = ?",
        (profile["id"],),
    ).fetchall()
    conn.close()
    return jsonify({"profile": dict(profile), "fees": [dict(f) for f in fees]})


@app.get("/api/ao/fees")
@require_auth(roles=["ao"])
def ao_fees():
    search = request.args.get("search", "").strip().lower()
    conn = get_db_connection()
    if search:
        rows = conn.execute(
            """
            SELECT f.*, (f.total_fee - f.amount_paid) AS balance_due, st.roll_number, u.full_name
            FROM fees f
            JOIN students st ON st.id = f.student_id
            JOIN users u ON u.id = st.user_id
            WHERE lower(st.roll_number) LIKE ? OR lower(u.full_name) LIKE ?
            ORDER BY st.roll_number ASC
            """,
            (f"%{search}%", f"%{search}%"),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT f.*, (f.total_fee - f.amount_paid) AS balance_due, st.roll_number, u.full_name
            FROM fees f
            JOIN students st ON st.id = f.student_id
            JOIN users u ON u.id = st.user_id
            ORDER BY st.roll_number ASC
            """
        ).fetchall()
    conn.close()
    return jsonify({"records": [dict(r) for r in rows]})


if __name__ == "__main__":
    print("Ensure users table hashes use Werkzeug format when running standalone Flask backend.")
    # Example hash helper for new accounts: generate_password_hash("YourPassword")
    _ = generate_password_hash
    app.run(host="127.0.0.1", port=5000, debug=False)
