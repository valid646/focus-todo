# -*- coding: utf-8 -*-
"""接口自测：仅用 Python 标准库 unittest + urllib.request。

先启动服务（127.0.0.1:8000），再运行：
    python backend/test_api.py
可用环境变量 FOCUS_API_BASE 覆盖地址，例如 FOCUS_API_BASE=http://192.168.1.10:8000。
"""
import json
import os
import secrets
import unittest
import urllib.error
import urllib.request

BASE = os.environ.get("FOCUS_API_BASE", "http://127.0.0.1:8000").rstrip("/")
USERNAME = "u_" + secrets.token_hex(4)  # 每次运行使用新用户名，避免历史数据干扰
PASSWORD = "Test123456"


def call(method, path, body=None, token=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf-8"))


class FocusApiTest(unittest.TestCase):
    token = None

    def test_01_health(self):
        status, body = call("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"code": 0, "message": "ok", "data": {"status": "ok"}})

    def test_02_register(self):
        status, body = call("POST", "/api/auth/register", {"username": USERNAME, "password": PASSWORD})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["code"], 0)
        self.assertTrue(body["data"]["token"])
        self.assertEqual(body["data"]["user"]["username"], USERNAME)
        self.assertIsInstance(body["data"]["user"]["id"], int)
        FocusApiTest.token = body["data"]["token"]

    def test_03_duplicate_register(self):
        status, body = call("POST", "/api/auth/register", {"username": USERNAME, "password": PASSWORD})
        self.assertEqual(status, 409, body)
        self.assertEqual(body["message"], "用户名已存在")

    def test_04_empty_and_invalid_input(self):
        for payload in (
            {},
            {"username": "", "password": ""},
            {"username": "a!@#", "password": "123"},
            {"username": "a" * 100, "password": "b" * 100},
        ):
            status, body = call("POST", "/api/auth/register", payload)
            self.assertEqual(status, 400, (payload, body))
            self.assertTrue(body["message"])

    def test_05_login_wrong_password(self):
        status, body = call("POST", "/api/auth/login", {"username": USERNAME, "password": "Wrong123456"})
        self.assertEqual(status, 401, body)
        self.assertEqual(body["message"], "用户名或密码错误")

    def test_06_login_success(self):
        status, body = call("POST", "/api/auth/login", {"username": USERNAME, "password": PASSWORD})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["code"], 0)
        self.assertTrue(body["data"]["token"])

    def test_07_profile(self):
        status, body = call("GET", "/api/auth/profile")
        self.assertEqual(status, 401, body)
        self.assertEqual(body["message"], "登录已过期，请重新登录")
        status, body = call("GET", "/api/auth/profile", token=FocusApiTest.token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["data"]["user"]["username"], USERNAME)
        self.assertEqual(body["data"]["stats"]["totalSessions"], 0)

    def test_08_sessions(self):
        status, body = call("GET", "/api/sessions", token=FocusApiTest.token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["data"]["sessions"], [])

        payload = {
            "taskName": "单元测试专注",
            "durationMin": 25,
            "mode": "focus",
            "groupName": "测试分组",
            "finishedAt": "2026-12-22T12:00:00+08:00",
        }
        status, body = call("POST", "/api/sessions", payload, token=FocusApiTest.token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["data"]["session"]["taskName"], "单元测试专注")

        # 重复提交：不应产生第二条记录
        status, body = call("POST", "/api/sessions", payload, token=FocusApiTest.token)
        self.assertEqual(status, 200, body)
        status, body = call("GET", "/api/sessions", token=FocusApiTest.token)
        self.assertEqual(len(body["data"]["sessions"]), 1, body)

        # 非法输入不崩溃
        bad = dict(payload, taskName="", durationMin=-1)
        status, body = call("POST", "/api/sessions", bad, token=FocusApiTest.token)
        self.assertEqual(status, 400, body)
        status, body = call("POST", "/api/sessions", dict(payload, taskName="x" * 500), token=FocusApiTest.token)
        self.assertEqual(status, 400, body)

    def test_09_stats(self):
        status, body = call("GET", "/api/stats/summary", token=FocusApiTest.token)
        self.assertEqual(status, 200, body)
        for key in ("totalSessions", "totalMinutes", "todaySessions", "todayMinutes", "streakDays"):
            self.assertIn(key, body["data"])
        self.assertEqual(body["data"]["totalSessions"], 1)
        self.assertEqual(body["data"]["totalMinutes"], 25)


if __name__ == "__main__":
    print("目标服务:", BASE)
    unittest.main(verbosity=2)
