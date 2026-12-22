# -*- coding: utf-8 -*-
"""专注时间记录 - 自建 FastAPI 后端（本地演示用）。

依赖仅 fastapi + uvicorn；数据库用标准库 sqlite3，密码用 pbkdf2_hmac 加盐哈希，
JWT 用 hmac + base64 + json 自行实现 HS256 签名与校验。
JWT 密钥只从环境变量 FOCUS_JWT_SECRET 读取，默认值仅用于本地演示，切勿用于生产。
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "focus.db"

# 仅本地演示用默认值；部署时务必用环境变量 FOCUS_JWT_SECRET 覆盖。
JWT_SECRET = os.environ.get("FOCUS_JWT_SECRET", "dev-only-focus-secret-change-me")
JWT_TTL_SECONDS = 7 * 24 * 3600
CN_TZ = timezone(timedelta(hours=8))  # 北京时间，用于"今日"和连续天数统计

USERNAME_RE = re.compile(r"^[\u4e00-\u9fa5A-Za-z0-9_]{3,20}$")
AUTH_400_MSG = "用户名需3-20位字母/数字/下划线/中文，密码6-32位"
UNAUTHORIZED_MSG = "登录已过期，请重新登录"
SERVER_ERROR_MSG = "服务异常，请稍后重试"

app = FastAPI(title="专注时间记录 API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_write_lock = threading.Lock()


# ------------------------------ 数据库 ------------------------------
def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with closing(_connect()) as conn, conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TEXT NOT NULL
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                task_name TEXT NOT NULL,
                duration_min INTEGER NOT NULL,
                mode TEXT NOT NULL,
                group_name TEXT NOT NULL DEFAULT '',
                finished_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                dedupe_key TEXT NOT NULL UNIQUE,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )"""
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)")


init_db()


# ------------------------------ 通用响应 ------------------------------
def ok(data: Any, message: str = "ok") -> JSONResponse:
    return JSONResponse({"code": 0, "message": message, "data": data})


def fail(code: int, message: str) -> JSONResponse:
    return JSONResponse({"code": code, "message": message}, status_code=code)


async def read_json(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        raw = await request.body()
        if not raw or not raw.strip():
            return None, fail(400, "请求体不能为空")
        data = json.loads(raw)
        if not isinstance(data, dict):
            return None, fail(400, "请求体必须是 JSON 对象")
        return data, None
    except Exception:
        return None, fail(400, "请求体必须是合法 JSON")


# ------------------------------ JWT ------------------------------
def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _sign(h: str, p: str) -> str:
    return _b64url(hmac.new(JWT_SECRET.encode("utf-8"), f"{h}.{p}".encode("utf-8"), hashlib.sha256).digest())


def make_token(user_id: int, username: str) -> str:
    now = int(time.time())
    h = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = {"sub": str(user_id), "usr": username, "iat": now, "exp": now + JWT_TTL_SECONDS}
    p = _b64url(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    return f"{h}.{p}.{_sign(h, p)}"


def parse_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        h, p, s = parts
        header = json.loads(_b64url_decode(h))
        if not isinstance(header, dict) or header.get("alg") != "HS256":
            return None
        if not hmac.compare_digest(_sign(h, p), s):
            return None
        payload = json.loads(_b64url_decode(p))
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        int(payload["sub"])
        return payload
    except Exception:
        return None


def require_user(request: Request) -> Tuple[Optional[sqlite3.Row], Optional[JSONResponse]]:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None, fail(401, UNAUTHORIZED_MSG)
    payload = parse_token(auth[7:].strip())
    if payload is None:
        return None, fail(401, UNAUTHORIZED_MSG)
    with closing(_connect()) as conn:
        row = conn.execute("SELECT id, username, created_at FROM users WHERE id = ?", (payload["sub"],)).fetchone()
    if row is None:
        return None, fail(401, UNAUTHORIZED_MSG)
    return row, None


# ------------------------------ 序列化与统计 ------------------------------
def user_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {"id": row["id"], "username": row["username"], "createdAt": row["created_at"]}


def session_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "taskName": row["task_name"],
        "durationMin": row["duration_min"],
        "mode": row["mode"],
        "groupName": row["group_name"],
        "finishedAt": row["finished_at"],
        "createdAt": row["created_at"],
    }


def _finished_date(value: str) -> Optional[date]:
    try:
        text = value.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=CN_TZ)
        return dt.astimezone(CN_TZ).date()
    except Exception:
        return None


def stats_for(user_id: int) -> Dict[str, int]:
    with closing(_connect()) as conn:
        rows = conn.execute("SELECT duration_min, finished_at FROM sessions WHERE user_id = ?", (user_id,)).fetchall()
    today = datetime.now(CN_TZ).date()
    days = set()
    today_count = today_minutes = 0
    for row in rows:
        minutes = int(row["duration_min"])
        day = _finished_date(row["finished_at"])
        if day is None:
            continue
        days.add(day)
        if day == today:
            today_count += 1
            today_minutes += minutes
    streak = 0
    cursor = today if today in days else today - timedelta(days=1)
    while cursor in days:
        streak += 1
        cursor -= timedelta(days=1)
    return {
        "totalSessions": len(rows),
        "totalMinutes": sum(int(r["duration_min"]) for r in rows),
        "todaySessions": today_count,
        "todayMinutes": today_minutes,
        "streakDays": streak,
    }


# ------------------------------ 接口 ------------------------------
@app.get("/api/health")
async def health():
    return ok({"status": "ok"})


@app.post("/api/auth/register")
async def register(request: Request):
    body, err = await read_json(request)
    if err:
        return err
    username, password = body.get("username"), body.get("password")
    if (
        not isinstance(username, str)
        or not isinstance(password, str)
        or not USERNAME_RE.fullmatch(username)
        or not (6 <= len(password) <= 32)
    ):
        return fail(400, AUTH_400_MSG)
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120000).hex()
    created_at = datetime.now(CN_TZ).isoformat(timespec="seconds")
    try:
        with _write_lock, closing(_connect()) as conn, conn:
            cur = conn.execute(
                "INSERT INTO users(username, password_hash, salt, created_at) VALUES(?, ?, ?, ?)",
                (username, digest, salt, created_at),
            )
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return fail(409, "用户名已存在")
    except Exception:
        return fail(500, SERVER_ERROR_MSG)
    return ok({"token": make_token(user_id, username), "user": {"id": user_id, "username": username, "createdAt": created_at}})


@app.post("/api/auth/login")
async def login(request: Request):
    body, err = await read_json(request)
    if err:
        return err
    username, password = body.get("username"), body.get("password")
    if (
        not isinstance(username, str)
        or not isinstance(password, str)
        or not USERNAME_RE.fullmatch(username)
        or not (6 <= len(password) <= 32)
    ):
        return fail(400, AUTH_400_MSG)
    with closing(_connect()) as conn:
        row = conn.execute(
            "SELECT id, username, password_hash, salt, created_at FROM users WHERE username = ?", (username,)
        ).fetchone()
    if row is None:
        return fail(401, "用户名或密码错误")
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(row["salt"]), 120000).hex()
    if not hmac.compare_digest(digest, row["password_hash"]):
        return fail(401, "用户名或密码错误")
    return ok({"token": make_token(row["id"], row["username"]), "user": user_dict(row)})


@app.get("/api/auth/profile")
async def profile(request: Request):
    user, err = require_user(request)
    if err:
        return err
    stats = stats_for(user["id"])
    return ok({"user": user_dict(user), "stats": {"totalSessions": stats["totalSessions"], "totalMinutes": stats["totalMinutes"]}})


@app.get("/api/sessions")
async def list_sessions(request: Request):
    user, err = require_user(request)
    if err:
        return err
    with closing(_connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM sessions WHERE user_id = ? ORDER BY finished_at DESC, id DESC", (user["id"],)
        ).fetchall()
    return ok({"sessions": [session_dict(r) for r in rows]})


def _validate_session(body: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    task = body.get("taskName")
    if not isinstance(task, str) or not (1 <= len(task.strip()) <= 50):
        return None, fail(400, "任务名称不能为空且不超过50字")
    duration = body.get("durationMin")
    if isinstance(duration, bool):
        return None, fail(400, "专注时长需为1-1440分钟的整数")
    if isinstance(duration, str):
        try:
            duration = int(duration)
        except Exception:
            return None, fail(400, "专注时长需为1-1440分钟的整数")
    if not isinstance(duration, int) or not (1 <= duration <= 1440):
        return None, fail(400, "专注时长需为1-1440分钟的整数")
    mode = body.get("mode")
    if not isinstance(mode, str) or not (1 <= len(mode.strip()) <= 20):
        return None, fail(400, "模式不能为空且不超过20字")
    group = body.get("groupName", "")
    if group is None:
        group = ""
    if not isinstance(group, str) or len(group) > 50:
        return None, fail(400, "分组名称不能超过50字")
    finished = body.get("finishedAt")
    if not isinstance(finished, str) or not (1 <= len(finished.strip()) <= 40):
        return None, fail(400, "结束时间格式不正确")
    try:
        text = finished.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=CN_TZ)
        finished = dt.astimezone(CN_TZ).isoformat(timespec="seconds")
    except Exception:
        return None, fail(400, "结束时间格式不正确")
    return {
        "taskName": task.strip(),
        "durationMin": duration,
        "mode": mode.strip(),
        "groupName": group.strip(),
        "finishedAt": finished,
    }, None


@app.post("/api/sessions")
async def create_session(request: Request):
    user, err = require_user(request)
    if err:
        return err
    body, err = await read_json(request)
    if err:
        return err
    data, err = _validate_session(body)
    if err:
        return err
    raw_key = "|".join([str(user["id"]), data["taskName"], str(data["durationMin"]), data["mode"], data["groupName"], data["finishedAt"]])
    dedupe_key = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    created_at = datetime.now(CN_TZ).isoformat(timespec="seconds")
    try:
        with _write_lock, closing(_connect()) as conn, conn:
            existing = conn.execute("SELECT * FROM sessions WHERE dedupe_key = ?", (dedupe_key,)).fetchone()
            if existing is not None:
                return ok({"session": session_dict(existing)}, "重复提交，已返回已有记录")
            cur = conn.execute(
                """INSERT INTO sessions(user_id, task_name, duration_min, mode, group_name, finished_at, created_at, dedupe_key)
                   VALUES(?, ?, ?, ?, ?, ?, ?, ?)""",
                (user["id"], data["taskName"], data["durationMin"], data["mode"], data["groupName"], data["finishedAt"], created_at, dedupe_key),
            )
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (cur.lastrowid,)).fetchone()
    except sqlite3.IntegrityError:
        with closing(_connect()) as conn:
            row = conn.execute("SELECT * FROM sessions WHERE dedupe_key = ?", (dedupe_key,)).fetchone()
        if row is not None:
            return ok({"session": session_dict(row)}, "重复提交，已返回已有记录")
        return fail(500, SERVER_ERROR_MSG)
    except Exception:
        return fail(500, SERVER_ERROR_MSG)
    return ok({"session": session_dict(row)})


@app.get("/api/stats/summary")
async def stats_summary(request: Request):
    user, err = require_user(request)
    if err:
        return err
    return ok(stats_for(user["id"]))


@app.exception_handler(Exception)
async def unhandled_exception(request: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"code": 500, "message": SERVER_ERROR_MSG})
