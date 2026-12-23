"""Database connection helper for SQLite (with easy switch to MySQL)."""
import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
SQLITE_PATH = os.environ.get("SQLITE_DB_PATH", str(DATA_DIR / "college.db"))


def get_db_connection() -> sqlite3.Connection:
    """Open a SQLite connection with dictionary-style rows and foreign keys."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn
