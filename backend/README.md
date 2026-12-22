# 专注时间记录 · FastAPI 后端

自建后端（考核 R2/R4/R5/R6），依赖仅 `fastapi` + `uvicorn`，数据用标准库 `sqlite3` 存到 `backend/data/focus.db`（首次启动自动建表 `users` / `sessions`）。密码使用 `hashlib.pbkdf2_hmac` 加盐哈希，Token 使用 `hmac + base64 + json` 自实现 HS256 JWT，密钥只从环境变量 `FOCUS_JWT_SECRET` 读取，默认值为本地演示占位符，禁止用于生产、禁止写入前端代码。

## 一、启动方式

### 方式 A：本地 Python

Windows 用户可直接双击 `backend/start.bat`：脚本会切到 `backend/`、检查 Python（`python`，否则 `py -3`）与 `fastapi/uvicorn` 依赖（缺失时自动 `pip install -r requirements.txt`），然后按下面的命令启动服务；**运行中的窗口不能关**。

手动执行（等价命令）：

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000
# 可选：设置自己的 JWT 密钥
# FOCUS_JWT_SECRET=your-own-secret python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

浏览器打开 `http://127.0.0.1:8000/docs` 可看到 Swagger 文档；`http://127.0.0.1:8000/api/health` 返回 `{"code":0,"message":"ok","data":{"status":"ok"}}` 即启动成功。

### 方式 B：Docker（等效部署）

```bash
cd backend
docker compose up --build
# 或：docker build -t focus-api . && docker run -p 8000:8000 -v %cd%/data:/app/data focus-api
```

`docker-compose.yml` 已映射 `8000:8000`、挂载 `./data:/app/data`，并支持用环境变量覆盖 `FOCUS_JWT_SECRET`（Linux/macOS：`FOCUS_JWT_SECRET=... docker compose up --build`；Windows PowerShell：`$env:FOCUS_JWT_SECRET="..."; docker compose up --build`）。后端监听 `0.0.0.0`，模拟器/真机可用同一局域网 IP 访问。

## 二、接口清单（Base: `/api`）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 否 | 健康检查 |
| POST | `/api/auth/register` | 否 | 注册，返回 token + user；409 用户名已存在；400 参数非法 |
| POST | `/api/auth/login` | 否 | 登录，返回 token + user；401 用户名或密码错误 |
| GET | `/api/auth/profile` | 是 | 当前用户与总会话/总分钟数 |
| GET | `/api/sessions` | 是 | 专注记录列表（按结束时间倒序） |
| POST | `/api/sessions` | 是 | 新增专注记录，字段校验 + 长度限制；相同内容重复提交返回已有记录，不产生重复数据 |
| GET | `/api/stats/summary` | 是 | 总次数、总分钟、今日次数、今日分钟、连续天数 |

鉴权头：`Authorization: Bearer <token>`。缺失/过期/篡改的 token 均返回 `401 {"code":401,"message":"登录已过期，请重新登录"}`。所有响应统一为 `{"code":0,"message":"ok","data":...}`，失败时 HTTP 状态码与 `code` 一致。

字段约束：用户名 3-20 位中文/字母/数字/下划线，密码 6-32 位；`taskName` 1-50 字，`durationMin` 1-1440 整数，`mode` 1-20 字，`groupName` ≤50 字，`finishedAt` 为 ISO 时间字符串（支持 `Z` 结尾）。空输入、特殊字符、超长文本都返回明确中文 message，不会抛 500。

## 三、curl 验证

```bash
# 健康检查
curl http://127.0.0.1:8000/api/health

# 注册（把 username / password 换成你自己的测试值，密码 6-32 位）
curl -X POST http://127.0.0.1:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"test_user01","password":"请替换为6到32位测试密码"}'

# 登录（返回的 token 复制给下一步）
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test_user01","password":"请替换为6到32位测试密码"}'

# 带 token 访问受保护接口
curl http://127.0.0.1:8000/api/auth/profile -H "Authorization: Bearer <token>"
curl http://127.0.0.1:8000/api/sessions -H "Authorization: Bearer <token>"
curl -X POST http://127.0.0.1:8000/api/sessions \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"taskName":"写论文","durationMin":25,"mode":"focus","groupName":"学习","finishedAt":"2026-12-22T12:00:00+08:00"}'
curl http://127.0.0.1:8000/api/stats/summary -H "Authorization: Bearer <token>"
```

## 四、接口自测

服务运行后执行（仅用标准库，无需安装额外测试依赖）：

```bash
python backend/test_api.py
```

覆盖：health、注册、重复注册 409、空输入/特殊字符/超长文本 400、登录、错误密码 401、profile 带 token 成功/不带 token 401、sessions 增查与重复提交幂等、stats summary。可用 `FOCUS_API_BASE` 指定服务地址。

## 五、微信开发者工具核验 R2（真实 `wx.request` 调用）

1. 确认后端已启动，开发者工具能访问：模拟器用 `http://127.0.0.1:8000`；真机调试用电脑局域网 IP，如 `http://192.168.x.x:8000`（手机与电脑需同一 Wi-Fi，防火墙放行 8000 端口）。
2. 微信开发者工具 → 右上角「详情」→「本地设置」→ 勾选「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」。该选项仅对开发者工具/模拟器生效；正式发布需配置合法域名并使用 HTTPS。
3. 在小程序里完成注册/登录并新增一条专注记录，打开调试器 →「Network」面板，筛选 `api`，可看到 `POST /api/auth/login`、`POST /api/sessions` 等请求，状态码 200、响应体 `code:0`，即为 R2 的抓包证据；同时可截图展示 `GET /api/health`。
4. 前端约定：Base URL 默认 `http://127.0.0.1:8000/api`（真机改为局域网 IP）；token 由 `utils/auth.js` 存 `wx.setStorageSync('focus_auth_token', token)`；所有请求带 `Authorization: Bearer <token>`；收到 401 时清除本地登录态并提示重新登录；网络失败（fail 回调）提示「网络连接失败，请检查后端服务后重试」并提供重试按钮。

> 安全说明：本仓库不含任何真实第三方 API key。JWT 密钥只允许在服务端环境变量中配置，前端不得出现任何密钥或签名逻辑。
