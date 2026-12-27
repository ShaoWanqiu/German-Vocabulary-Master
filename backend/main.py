import csv
import io
import os
import random
import sqlite3
from pathlib import Path

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from gtts import gTTS
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")
if not os.getenv("OPENROUTER_API_KEY"):
    load_dotenv(BASE_DIR.parent / ".env")

app = FastAPI(title="German Vocab API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = BASE_DIR / "user_progress.db"
CSV_PATH = BASE_DIR / "german_vocab.csv"

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_BASE_URL = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "deepseek/deepseek-chat")
API_URL = f"{OPENROUTER_BASE_URL}/chat/completions"


def get_db():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS user_progress (
            word TEXT PRIMARY KEY,
            is_learned INTEGER DEFAULT 0,
            is_favorite INTEGER DEFAULT 0
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS ai_explanations (
            word TEXT PRIMARY KEY,
            explanation TEXT
        )
        """
    )
    conn.commit()
    conn.close()


init_db()


def resolve_csv_path() -> Path | None:
    if CSV_PATH.exists():
        return CSV_PATH
    parent_csv = BASE_DIR.parent / "german_vocab.csv"
    if parent_csv.exists():
        return parent_csv
    return None


def load_csv_vocab():
    target_csv = resolve_csv_path()
    vocab_list = []

    if target_csv:
        with open(target_csv, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for idx, row in enumerate(reader):
                word_raw = " ".join((row.get("word") or "").split())
                if word_raw:
                    article = ""
                    word_clean = word_raw
                    parts = word_raw.split(" ", 1)
                    if len(parts) == 2 and parts[0].lower() in ["der", "die", "das"]:
                        article = parts[0].lower()
                        word_clean = parts[1].strip()

                    vocab_list.append(
                        {
                            "id": idx + 1,
                            "word": word_clean,
                            "article": article,
                            "full_word": word_raw,
                            "pos_meaning": (row.get("pos_meaning") or "").strip(),
                            "example": (row.get("example") or "").strip(),
                            "collocation": (row.get("collocation") or "").strip(),
                            "conjugation": (row.get("conjugation") or "").strip(),
                            "association": (row.get("association") or "").strip(),
                        }
                    )
    return vocab_list


@app.get("/api/vocab")
def get_vocab(shuffle: bool = Query(False, description="是否在后端打乱顺序")):
    words = load_csv_vocab()

    if shuffle:
        random.shuffle(words)

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT word, is_learned, is_favorite FROM user_progress")
    progress_map = {row["word"]: dict(row) for row in cursor.fetchall()}
    conn.close()

    for item in words:
        key = item["full_word"] if item["full_word"] else item["word"]
        w_status = progress_map.get(key, {})
        item["is_learned"] = w_status.get("is_learned", 0)
        item["is_favorite"] = w_status.get("is_favorite", 0)

    return words


class StatusUpdate(BaseModel):
    word: str


@app.patch("/api/vocab/favorite")
def toggle_favorite(data: StatusUpdate):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT is_favorite, is_learned FROM user_progress WHERE word = ?", (word,))
    row = cursor.fetchone()

    if row:
        new_fav = 0 if row["is_favorite"] else 1
        new_learned = 0 if new_fav == 1 else row["is_learned"]
        cursor.execute(
            "UPDATE user_progress SET is_favorite = ?, is_learned = ? WHERE word = ?",
            (new_fav, new_learned, word),
        )
    else:
        new_fav = 1
        new_learned = 0
        cursor.execute(
            "INSERT INTO user_progress (word, is_favorite, is_learned) VALUES (?, ?, ?)",
            (word, new_fav, new_learned),
        )

    conn.commit()
    conn.close()
    return {"word": word, "is_favorite": new_fav, "is_learned": new_learned}


@app.patch("/api/vocab/learned")
def toggle_learned(data: StatusUpdate):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT is_learned, is_favorite FROM user_progress WHERE word = ?", (word,))
    row = cursor.fetchone()

    if row:
        new_learned = 0 if row["is_learned"] else 1
        new_fav = 0 if new_learned == 1 else row["is_favorite"]
        cursor.execute(
            "UPDATE user_progress SET is_learned = ?, is_favorite = ? WHERE word = ?",
            (new_learned, new_fav, word),
        )
    else:
        new_learned = 1
        new_fav = 0
        cursor.execute(
            "INSERT INTO user_progress (word, is_learned, is_favorite) VALUES (?, ?, ?)",
            (word, new_learned, new_fav),
        )

    conn.commit()
    conn.close()
    return {"word": word, "is_learned": new_learned, "is_favorite": new_fav}


@app.post("/api/vocab/reset")
def reset_progress():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM user_progress")
    conn.commit()
    conn.close()
    return {"message": "Reset successful"}


# --- 语音朗读接口 (gTTS 免费方案) ---


class TTSRequest(BaseModel):
    word: str


@app.post("/api/vocab/tts")
def text_to_speech(req: TTSRequest):
    if not req.word.strip():
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    try:
        tts = gTTS(text=req.word, lang="de", slow=False)
        audio_fp = io.BytesIO()
        tts.write_to_fp(audio_fp)
        audio_fp.seek(0)
        return StreamingResponse(audio_fp, media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS error: {str(e)}")


# --- AI 缓存与解释接口 ---


@app.get("/api/ai/cache/{word:path}")
def get_ai_cache(word: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT explanation FROM ai_explanations WHERE word = ?", (word,))
    row = cursor.fetchone()
    conn.close()
    return {"explanation": row["explanation"] if row else None}


class AISaveRequest(BaseModel):
    word: str
    explanation: str


@app.post("/api/ai/save")
def save_ai_explanation(data: AISaveRequest):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT OR REPLACE INTO ai_explanations (word, explanation) VALUES (?, ?)",
        (word, data.explanation),
    )
    conn.commit()
    conn.close()
    return {"status": "saved"}


class AIRequest(BaseModel):
    word: str
    meaning: str = ""


@app.post("/api/ai/explain")
def ai_explain(req: AIRequest):
    if not OPENROUTER_API_KEY:
        return {"explanation": "⚠️ 未检测到 OPENROUTER_API_KEY，请检查 .env 文件！"}

    prompt = f"""
你是一位专业的德语教师，擅长德语构词法、词源分析和联想记忆。

请帮助学生理解并记住下面这个德语单词，而不是简单翻译它。

【单词】
{req.word}

【释义】
{req.meaning}

请完成以下分析：
1. 构造：分析这个单词是否可以拆分为前缀、词根、后缀或其他组成部分。
2. 词族：如果存在明显的共同词根，请给出 1-3 个相关德语单词。
3. 记忆：设计一个简短、有趣、有画面感的记忆方法。

总长度控制在 120 字以内。
"""

    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "HTTP-Referer": "http://localhost:5173",
        "X-Title": "German Vocab Master",
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(
            API_URL,
            headers=headers,
            json={
                "model": OPENROUTER_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.7,
            },
            timeout=15,
        )
        data = response.json()
        if response.status_code != 200:
            return {
                "explanation": f"⚠️ AI 报错: {data.get('error', {}).get('message', '未知错误')}"
            }

        return {"explanation": data["choices"][0]["message"]["content"]}
    except Exception as e:
        return {"explanation": f"⚠️ AI 服务异常: {str(e)}"}