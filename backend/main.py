import csv
import io
import json
import os
import random
import re
from pathlib import Path
from typing import Optional

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from gtts import gTTS
from pydantic import BaseModel
from pymongo import MongoClient
from pymongo.errors import PyMongoError

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")
if not os.getenv("OPENROUTER_API_KEY"):
    load_dotenv(BASE_DIR.parent / ".env")

app = FastAPI(title="German Vocab API")

cors_raw = os.getenv("CORS_ORIGINS", "*").strip()
allow_origins = (
    ["*"]
    if cors_raw == "*"
    else [origin.strip() for origin in cors_raw.split(",") if origin.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

CSV_PATH = BASE_DIR / "german_vocab.csv"

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017").strip()
MONGODB_DB = os.getenv("MONGODB_DB", "german_vocab").strip()

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_BASE_URL = os.getenv(
    "OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"
).rstrip("/")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "deepseek/deepseek-chat")
API_URL = f"{OPENROUTER_BASE_URL}/chat/completions"

_mongo_client: Optional[MongoClient] = None
_indexes_ready = False

VALID_AUTOFILL_STATUSES = {"success", "needs_confirmation", "ambiguous", "invalid"}
VOCAB_FIELDS = (
    "word",
    "pos_meaning",
    "example",
    "collocation",
    "conjugation",
    "association",
)


def get_db():
    global _mongo_client, _indexes_ready
    if not MONGODB_URI:
        raise HTTPException(status_code=500, detail="MONGODB_URI is not configured")

    if _mongo_client is None:
        _mongo_client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)

    db = _mongo_client[MONGODB_DB]
    if not _indexes_ready:
        try:
            db["user_progress"].create_index("word", unique=True)
            db["ai_explanations"].create_index("word", unique=True)
            db["custom_vocab"].create_index("word", unique=True)
            _indexes_ready = True
        except PyMongoError as e:
            raise HTTPException(status_code=503, detail=f"MongoDB index error: {str(e)}")

    return db


@app.get("/health")
def health_check():
    db = get_db()
    try:
        db.command("ping")
        return {"status": "ok", "database": MONGODB_DB}
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB ping failed: {str(e)}")


def resolve_csv_path() -> Optional[Path]:
    if CSV_PATH.exists():
        return CSV_PATH
    parent_csv = BASE_DIR.parent / "german_vocab.csv"
    if parent_csv.exists():
        return parent_csv
    return None


def parse_word_entry(word_raw: str) -> tuple[str, str, str]:
    """返回 (word_clean_不带冠词, article, normalized_原文)。"""
    normalized = " ".join((word_raw or "").split())
    article = ""
    word_clean = normalized
    parts = normalized.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() in ["der", "die", "das"]:
        article = parts[0].lower()
        word_clean = parts[1].strip()
    return word_clean, article, normalized


def load_csv_vocab():
    target_csv = resolve_csv_path()
    vocab_list = []

    if target_csv:
        with open(target_csv, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for idx, row in enumerate(reader):
                word_clean, article, full_word = parse_word_entry(row.get("word") or "")
                if word_clean:
                    vocab_list.append(
                        {
                            "id": idx + 1,
                            "word": word_clean,
                            "article": article,
                            "full_word": full_word,
                            "pos_meaning": (row.get("pos_meaning") or "").strip(),
                            "example": (row.get("example") or "").strip(),
                            "collocation": (row.get("collocation") or "").strip(),
                            "conjugation": (row.get("conjugation") or "").strip(),
                            "association": (row.get("association") or "").strip(),
                            "source": "csv",
                        }
                    )
    return vocab_list


@app.get("/api/vocab")
def get_vocab(shuffle: bool = Query(False, description="是否在后端打乱顺序")):
    words = load_csv_vocab()

    db = get_db()
    try:
        custom_docs = list(db["custom_vocab"].find({}, {"_id": 0}))
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB read error: {str(e)}")

    csv_keys = {w["word"].lower() for w in words}
    custom_items = []
    seen_custom = set()
    for c in custom_docs:
        word_clean, article, _ = parse_word_entry(c.get("word") or "")
        if not word_clean:
            continue
        low = word_clean.lower()
        if low in csv_keys or low in seen_custom:
            continue
        seen_custom.add(low)
        custom_items.append(
            {
                "id": 0,
                "word": word_clean,
                "article": article,
                "full_word": word_clean,
                "pos_meaning": (c.get("pos_meaning") or "").strip(),
                "example": (c.get("example") or "").strip(),
                "collocation": (c.get("collocation") or "").strip(),
                "conjugation": (c.get("conjugation") or "").strip(),
                "association": (c.get("association") or "").strip(),
                "source": "custom",
            }
        )

    words = custom_items + words
    for idx, item in enumerate(words):
        item["id"] = idx + 1

    if shuffle:
        random.shuffle(words)

    try:
        docs = db["user_progress"].find(
            {}, {"_id": 0, "word": 1, "is_learned": 1, "is_favorite": 1}
        )
        progress_map = {doc["word"]: doc for doc in docs}
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB read error: {str(e)}")

    for item in words:
        key = item["full_word"] if item["full_word"] else item["word"]
        w_status = progress_map.get(key) or progress_map.get(item["word"]) or {}
        item["is_learned"] = int(w_status.get("is_learned", 0))
        item["is_favorite"] = int(w_status.get("is_favorite", 0))

    return words


class CustomVocabCreate(BaseModel):
    word: str
    article: str = ""
    pos_meaning: str = ""
    example: str = ""
    collocation: str = ""
    conjugation: str = ""
    association: str = ""


class CustomVocabUpdate(BaseModel):
    old_word: str
    word: str
    article: str = ""
    pos_meaning: str = ""
    example: str = ""
    collocation: str = ""
    conjugation: str = ""
    association: str = ""


class CustomVocabDelete(BaseModel):
    word: str


@app.post("/api/vocab/custom")
def add_custom_vocab(data: CustomVocabCreate):
    word_clean, parsed_article, _ = parse_word_entry(data.word)
    if not word_clean:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    hint_article = (data.article or "").strip().lower()
    article = hint_article if hint_article in {"der", "die", "das"} else parsed_article

    doc = {
        "word": word_clean,
        "pos_meaning": data.pos_meaning.strip(),
        "example": data.example.strip(),
        "collocation": data.collocation.strip(),
        "conjugation": data.conjugation.strip(),
        "association": data.association.strip(),
        "source": "custom",
    }

    db = get_db()
    try:
        db["custom_vocab"].update_one(
            {"word": word_clean},
            {"$set": doc},
            upsert=True,
        )
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB write error: {str(e)}")

    return {
        "status": "saved",
        "item": {
            "word": word_clean,
            "article": article,
            "full_word": word_clean,
            "pos_meaning": doc["pos_meaning"],
            "example": doc["example"],
            "collocation": doc["collocation"],
            "conjugation": doc["conjugation"],
            "association": doc["association"],
            "source": "custom",
            "is_learned": 0,
            "is_favorite": 0,
        },
    }


@app.put("/api/vocab/custom")
def update_custom_vocab(data: CustomVocabUpdate):
    old_clean, _, _ = parse_word_entry(data.old_word)
    word_clean, parsed_article, _ = parse_word_entry(data.word)
    if not old_clean or not word_clean:
        raise HTTPException(
            status_code=400, detail="old_word and word cannot be empty"
        )

    hint_article = (data.article or "").strip().lower()
    article = hint_article if hint_article in {"der", "die", "das"} else parsed_article

    doc = {
        "word": word_clean,
        "pos_meaning": data.pos_meaning.strip(),
        "example": data.example.strip(),
        "collocation": data.collocation.strip(),
        "conjugation": data.conjugation.strip(),
        "association": data.association.strip(),
        "source": "custom",
    }

    db = get_db()
    col = db["custom_vocab"]
    try:
        existing = col.find_one({"word": old_clean})
        if not existing:
            raise HTTPException(status_code=404, detail="Custom word not found")

        if old_clean != word_clean:
            conflict = col.find_one({"word": word_clean})
            if conflict:
                raise HTTPException(
                    status_code=409,
                    detail="Target custom word already exists",
                )

            col.delete_one({"word": old_clean})
            col.update_one({"word": word_clean}, {"$set": doc}, upsert=True)

            prog = db["user_progress"].find_one({"word": old_clean}, {"_id": 0})
            if prog:
                db["user_progress"].delete_one({"word": old_clean})
                db["user_progress"].update_one(
                    {"word": word_clean},
                    {
                        "$set": {
                            "word": word_clean,
                            "is_learned": int(prog.get("is_learned", 0)),
                            "is_favorite": int(prog.get("is_favorite", 0)),
                        }
                    },
                    upsert=True,
                )

            ai_doc = db["ai_explanations"].find_one({"word": old_clean}, {"_id": 0})
            if ai_doc:
                db["ai_explanations"].delete_one({"word": old_clean})
                db["ai_explanations"].update_one(
                    {"word": word_clean},
                    {
                        "$set": {
                            "word": word_clean,
                            "explanation": ai_doc.get("explanation", ""),
                        }
                    },
                    upsert=True,
                )
        else:
            col.update_one({"word": old_clean}, {"$set": doc})
    except HTTPException:
        raise
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB write error: {str(e)}")

    prog_now = db["user_progress"].find_one({"word": word_clean}, {"_id": 0}) or {}
    return {
        "status": "updated",
        "old_word": old_clean,
        "item": {
            "word": word_clean,
            "article": article,
            "full_word": word_clean,
            "pos_meaning": doc["pos_meaning"],
            "example": doc["example"],
            "collocation": doc["collocation"],
            "conjugation": doc["conjugation"],
            "association": doc["association"],
            "source": "custom",
            "is_learned": int(prog_now.get("is_learned", 0)),
            "is_favorite": int(prog_now.get("is_favorite", 0)),
        },
    }


@app.delete("/api/vocab/custom")
def delete_custom_vocab(data: CustomVocabDelete):
    word_clean, _, _ = parse_word_entry(data.word)
    if not word_clean:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    db = get_db()
    try:
        res = db["custom_vocab"].delete_one({"word": word_clean})
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB delete error: {str(e)}")

    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Custom word not found")
    return {"status": "deleted", "word": word_clean}


class VocabAutofillRequest(BaseModel):
    word: str
    article: str = ""
    pos_meaning: str = ""
    example: str = ""
    collocation: str = ""
    conjugation: str = ""
    association: str = ""


def _extract_json_object(text: str) -> dict:
    cleaned = re.sub(
        r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.MULTILINE
    )
    match = re.search(r"\{[\s\S]*\}", cleaned)
    raw = match.group(0) if match else cleaned
    return json.loads(raw)


def _normalize_autofill_payload(parsed: dict, locked_article: str) -> dict:
    raw_status = str(parsed.get("status") or "success").strip().lower()
    status = raw_status if raw_status in VALID_AUTOFILL_STATUSES else "success"

    raw_issues = parsed.get("issues")
    issues = []
    if isinstance(raw_issues, list):
        for item in raw_issues:
            if isinstance(item, dict):
                issues.append(
                    {
                        "field": str(item.get("field") or "").strip(),
                        "type": str(item.get("type") or "").strip(),
                        "original": str(item.get("original") or "").strip(),
                        "suggestion": str(item.get("suggestion") or "").strip(),
                        "reason": str(item.get("reason") or "").strip(),
                    }
                )

    raw_senses = parsed.get("senses")
    senses = []
    if isinstance(raw_senses, list):
        for item in raw_senses:
            if isinstance(item, dict):
                senses.append(
                    {
                        "meaning": str(item.get("meaning") or "").strip(),
                        "pos": str(item.get("pos") or "").strip(),
                        "example": str(item.get("example") or "").strip(),
                    }
                )

    empty_vocab = {field: "" for field in VOCAB_FIELDS}
    if status != "success":
        return {
            "status": status,
            "issues": issues,
            "senses": senses,
            "vocabulary": empty_vocab,
        }

    raw_vocab = parsed.get("vocabulary")
    vocab = dict(empty_vocab)
    if isinstance(raw_vocab, dict):
        for field in VOCAB_FIELDS:
            vocab[field] = str(raw_vocab.get(field) or "").strip()

    word_clean, parsed_article, _ = parse_word_entry(vocab["word"])
    vocab["word"] = word_clean
    article = locked_article or parsed_article

    return {
        "status": status,
        "article": article,
        "issues": issues,
        "senses": senses,
        "vocabulary": vocab,
    }


@app.post("/api/vocab/custom/autofill")
def autofill_custom_vocab(req: VocabAutofillRequest):
    word_clean, parsed_article, _ = parse_word_entry(req.word)
    if not word_clean:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    if not OPENROUTER_API_KEY:
        raise HTTPException(
            status_code=500, detail="OPENROUTER_API_KEY is not configured"
        )

    hint_article = (req.article or "").strip().lower()
    locked_article = (
        hint_article if hint_article in {"der", "die", "das"} else parsed_article
    )

    locked_fields = {
        "word": word_clean,
        "pos_meaning": req.pos_meaning.strip(),
        "example": req.example.strip(),
        "collocation": req.collocation.strip(),
        "conjugation": req.conjugation.strip(),
        "association": req.association.strip(),
    }
    filled_summary = (
        "\n".join(f"- {k}: {v}" for k, v in locked_fields.items() if v) or "- 无"
    )

    prompt = f"""
你是一位严谨的德语词典编辑，面向中文母语的德语学习者。

你的任务是优先自动纠正用户输入的明显问题，结合已有内容确定目标词义，并生成准确、自然的德语词汇卡片草稿（严格匹配 german_vocab.csv 的风格）。

【用户输入】
{filled_summary}

【冠词提示】
{locked_article or "无"}

【CSV 风格参考】
- Ablauf | "der , ..e 流出；排水口，(时间的)经过" | | die geschichtlichen Abläufe 历史进程 | | "Ablehnung, -en f. 拒绝"

【处理原则】
- 优先自动纠正明显错误并生成可用草稿，不要因为轻微问题轻易拒答。
- 德语名词首字母小写但拼写正确时，直接按规范词形处理，不视为严重错误，也不阻断为 needs_confirmation。
- 识别变位、复数、分词等合法形式，不要误判为拼写错误。
- 用户已填写且正确的字段保留原意；仅在存在明显冲突或无法判断时返回 needs_confirmation 或 ambiguous。
- 单个高频词且无冲突时，优先按最常见词义填充 vocabulary，并在 senses 列出其他常见义项供参考。
- 无法识别的词返回 invalid。
- 不确定或拿不准的信息宁可留空（""），不要编造词源或强行拆词。
- 所有字段必须围绕同一个目标词义。

【自动补全规范】
- word：纯词形，不带前置 der/die/das（如 Ablagerung、ablehnen）。
- pos_meaning：名词尽量按 "die/der/das , -en/..e 中文释义" 风格写；动词/形容词写词性 + 中文释义（如 Vt. 拒绝，否决）。
- example：德语例句 + 中文翻译（如 Er hat die Einladung abgelehnt.他拒绝了邀请。）。
- collocation：常见搭配或短语（可附中文释义）。
- conjugation：默认可留空（""），仅在有明确补充变位/形式时填写。
- association：相关的派生词、复合词或简短联想（如 "Ablehnung, -en f. 拒绝"）。

【输出】
只返回合法 JSON 对象，不要 Markdown 代码块或任何多余解释。

{{
  "status": "success",
  "issues": [],
  "senses": [],
  "vocabulary": {{
    "word": "",
    "pos_meaning": "",
    "example": "",
    "collocation": "",
    "conjugation": "",
    "association": ""
  }}
}}

status 只能为：success、needs_confirmation、ambiguous、invalid。
issues 元素格式：{{"field": "", "type": "", "original": "", "suggestion": "", "reason": ""}}
senses 元素格式：{{"meaning": "", "pos": "", "example": ""}}

在 needs_confirmation、ambiguous、invalid 状态下，不要生成未经确认的最终词条，vocabulary 各字段必须为空字符串。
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
                "temperature": 0.3,
            },
            timeout=25,
        )
        data = response.json()
        if response.status_code != 200:
            msg = data.get("error", {}).get("message", "未知错误")
            raise HTTPException(status_code=502, detail=f"AI 报错: {msg}")

        content = data["choices"][0]["message"]["content"]
        parsed = _extract_json_object(content)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 自动填写失败: {str(e)}")

    return _normalize_autofill_payload(parsed, locked_article)


class StatusUpdate(BaseModel):
    word: str


@app.patch("/api/vocab/favorite")
def toggle_favorite(data: StatusUpdate):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    db = get_db()
    col = db["user_progress"]
    try:
        doc = col.find_one({"word": word}, {"_id": 0, "is_favorite": 1, "is_learned": 1})
        if doc:
            new_fav = 0 if doc.get("is_favorite") else 1
            new_learned = 0 if new_fav == 1 else int(doc.get("is_learned", 0))
        else:
            new_fav = 1
            new_learned = 0

        col.update_one(
            {"word": word},
            {"$set": {"word": word, "is_favorite": new_fav, "is_learned": new_learned}},
            upsert=True,
        )
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB write error: {str(e)}")

    return {"word": word, "is_favorite": new_fav, "is_learned": new_learned}


@app.patch("/api/vocab/learned")
def toggle_learned(data: StatusUpdate):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    db = get_db()
    col = db["user_progress"]
    try:
        doc = col.find_one({"word": word}, {"_id": 0, "is_learned": 1, "is_favorite": 1})
        if doc:
            new_learned = 0 if doc.get("is_learned") else 1
            new_fav = 0 if new_learned == 1 else int(doc.get("is_favorite", 0))
        else:
            new_learned = 1
            new_fav = 0

        col.update_one(
            {"word": word},
            {"$set": {"word": word, "is_learned": new_learned, "is_favorite": new_fav}},
            upsert=True,
        )
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB write error: {str(e)}")

    return {"word": word, "is_learned": new_learned, "is_favorite": new_fav}


@app.post("/api/vocab/reset")
def reset_progress():
    db = get_db()
    try:
        db["user_progress"].delete_many({})
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB delete error: {str(e)}")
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
    db = get_db()
    try:
        doc = db["ai_explanations"].find_one(
            {"word": word}, {"_id": 0, "explanation": 1}
        )
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB read error: {str(e)}")
    return {"explanation": doc["explanation"] if doc else None}


class AISaveRequest(BaseModel):
    word: str
    explanation: str


@app.post("/api/ai/save")
def save_ai_explanation(data: AISaveRequest):
    word = data.word.strip()
    if not word:
        raise HTTPException(status_code=400, detail="Word cannot be empty")

    db = get_db()
    try:
        db["ai_explanations"].update_one(
            {"word": word},
            {"$set": {"word": word, "explanation": data.explanation}},
            upsert=True,
        )
    except PyMongoError as e:
        raise HTTPException(status_code=503, detail=f"MongoDB write error: {str(e)}")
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