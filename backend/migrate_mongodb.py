import os
import sqlite3
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
if not os.getenv("MONGODB_URI"):
    load_dotenv(BASE_DIR.parent / ".env")

SQLITE_PATH = Path(os.getenv("SQLITE_PATH", BASE_DIR / "user_progress.db"))
MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
MONGODB_DB = os.getenv("MONGODB_DB", "german_vocab").strip()

if not MONGODB_URI:
    raise RuntimeError("请先设置 MONGODB_URI")

if not SQLITE_PATH.exists():
    raise FileNotFoundError(f"找不到 SQLite 文件: {SQLITE_PATH}")

conn = sqlite3.connect(str(SQLITE_PATH))
conn.row_factory = sqlite3.Row
cur = conn.cursor()

progress_rows = cur.execute(
    "SELECT word, is_learned, is_favorite FROM user_progress"
).fetchall()
ai_rows = cur.execute(
    "SELECT word, explanation FROM ai_explanations"
).fetchall()
conn.close()

client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
db = client[MONGODB_DB]

progress_col = db["user_progress"]
ai_col = db["ai_explanations"]

progress_col.create_index("word", unique=True)
ai_col.create_index("word", unique=True)

if progress_rows:
    ops = [
        UpdateOne(
            {"word": r["word"]},
            {
                "$set": {
                    "word": r["word"],
                    "is_learned": int(r["is_learned"] or 0),
                    "is_favorite": int(r["is_favorite"] or 0),
                }
            },
            upsert=True,
        )
        for r in progress_rows
    ]
    res = progress_col.bulk_write(ops, ordered=False)
    print(f"user_progress: 读取 {len(progress_rows)} 条，写入/更新 {res.upserted_count + res.modified_count} 条")
else:
    print("user_progress: 0 条")

if ai_rows:
    ops = [
        UpdateOne(
            {"word": r["word"]},
            {"$set": {"word": r["word"], "explanation": r["explanation"]}},
            upsert=True,
        )
        for r in ai_rows
    ]
    res = ai_col.bulk_write(ops, ordered=False)
    print(f"ai_explanations: 读取 {len(ai_rows)} 条，写入/更新 {res.upserted_count + res.modified_count} 条")
else:
    print("ai_explanations: 0 条")

client.close()