# Focus Todo｜专注时间记录微信小程序

个人效率 / 专注计时类课程作业：原生微信小程序（待办任务 + 番茄钟计时 + 数据统计 + 徽章）+ 自建 FastAPI 后端（账号注册登录 + 专注记录云同步），数据用 SQLite 本地存储，无第三方 SDK。

> 仓库地址：<https://github.com/valid646/foucus-todo>

---

## 一、目录结构

```
focus-todo/
├── README.md                     # 本文件
├── .gitignore
├── 答辩讲稿.md / 答辩讲稿-架构与选型.md
├── 答辩基础题-逐文件夹代码逻辑.md
├── 答辩-文件夹功能与四件套协作.md
├── 答辩应对文档-考核版.md
├── miniprogram/                  # 微信小程序工程（用开发者工具导入这一层）
│   ├── app.js / app.json / app.wxss / sitemap.json
│   ├── project.config.json       # appid: touristappid，setting.urlCheck: false
│   ├── config/index.js           # 默认设置、徽章规则、渐变主题表、API_BASE
│   ├── custom-tab-bar/           # 自研胶囊底部导航（四件套）
│   ├── pages/
│   │   ├── todo/                 # 待办任务列表（Tab1）
│   │   ├── todo-group/           # 待办集分组管理（Tab2）
│   │   ├── stats/                # 数据统计（Tab3）
│   │   ├── mine/                 # 我的：账号 / 徽章 / 设置（Tab4）
│   │   ├── focus/                # 专注计时页（非 tab）
│   │   └── login/                # 登录 / 注册页
│   ├── components/               # 业务组件（四件套齐全）
│   │   ├── task-card/            # 渐变任务卡片
│   │   ├── badge-item/           # 徽章卡片
│   │   └── session-item/         # 专注记录行
│   ├── assets/
│   │   ├── components/chart/     # 曲线图组件（canvas 2d）
│   │   ├── components/pie/       # 饼图组件（canvas 2d）
│   │   ├── components/calendar/  # 日历选择器组件
│   │   └── icons/README.txt      # 图标占位说明
│   ├── utils/                    # 工具层：api / auth / storage / timer / stats
│   │                             #         badges / record / store / validate
│   ├── scripts/logic-test.js     # 纯函数逻辑自测（node 运行，不打包）
│   ├── README.md                 # 小程序端详细说明
│   └── 导入后操作指引.md          # 零基础导入步骤（图文说明）
├── backend/                      # FastAPI 后端
│   ├── main.py                   # 全部接口 + SQLite + 自实现 HS256 JWT
│   ├── requirements.txt          # fastapi、uvicorn
│   ├── start.bat                 # Windows 一键启动脚本
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── test_api.py               # 接口自测（unittest）
│   ├── README.md                 # 后端说明
│   └── data/focus.db             # 运行时自动生成（已 .gitignore，不入库）
└── 交付物/                       # 考核交付文档
    ├── 开发文档-考核版.md
    ├── 开发文档-考核版.pdf
    ├── 开发文档.md
    ├── 开发文档.pdf
    └── 开发者文档.pdf
```

> 说明：`交付物/miniprogram/`、`交付物/backend/` 为历史快照，与主干源码重复且已过期，已在 `.gitignore` 中排除；压缩包 `*.zip` 同样不入库。`miniprogram/project.private.config.json` 是微信开发者工具按机器生成的私有配置，也不入库。

---

## 二、后端启动

环境要求：Python 3.9+（依赖仅 `fastapi`、`uvicorn`，数据存 `backend/data/focus.db`，首次启动自动建表）。

### 方式 A：Windows 一键（推荐）

双击 `backend/start.bat`：脚本自动检测 Python、缺依赖时执行 `pip install -r requirements.txt`，然后监听 `0.0.0.0:8000`。**运行窗口请保持打开**。

### 方式 B：手动命令行

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

### 方式 C：Docker

```bash
cd backend
docker compose up --build
```

`docker-compose.yml` 已映射 `8000:8000` 并把 `./data` 挂到 `/app/data`，可用环境变量 `FOCUS_JWT_SECRET` 覆盖 JWT 密钥。

### 启动成功验证

- 健康检查：<http://127.0.0.1:8000/api/health> 返回 `{"code":0,"message":"ok","data":{"status":"ok"}}`
- 接口文档：<http://127.0.0.1:8000/docs>

> 安全说明：JWT 密钥只从环境变量 `FOCUS_JWT_SECRET` 读取，代码里的默认值仅用于本地演示，禁止用于生产。

---

## 三、小程序导入与运行

1. 打开**微信开发者工具** → **导入项目** → 目录选择仓库里的 `miniprogram`（这一层能看到 `app.js` / `app.json` / `project.config.json`）。
2. AppID 使用「测试号」：`project.config.json` 中已配置 `"appid": "touristappid"`，项目名 `focus-todo`。
3. 模拟器调试：`project.config.json` 的 `setting.urlCheck` 已设为 `false`（不校验合法域名），直接连接本机 `http://127.0.0.1:8000`。
4. **真机预览**：手机与电脑连接同一 Wi-Fi，把 `miniprogram/config/index.js` 第 8 行的 `127.0.0.1` 改成电脑的局域网 IP，例如：
   ```js
   const API_BASE = 'http://192.168.x.x:8000/api';
   ```
   真机默认校验合法域名，需在微信公众平台配置 request 合法域名，或仅在开发者工具中用「开发版 / 真机调试」验证。

---

## 四、接口一览（Base：`http://<主机>:8000`）

后端路由以 `backend/main.py` 为准，共 7 个接口：

| 方法 | 路径 | 需要登录 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 否 | 健康检查，返回 `{"status":"ok"}` |
| POST | `/api/auth/register` | 否 | 注册，返回 token 与用户信息；用户名已存在返回 409 |
| POST | `/api/auth/login` | 否 | 登录，返回 token 与用户信息；用户名或密码错误返回 401 |
| GET | `/api/auth/profile` | 是 | 当前用户信息 + 总会话数 / 总分钟数 |
| GET | `/api/sessions` | 是 | 当前用户的专注记录列表（按结束时间倒序） |
| POST | `/api/sessions` | 是 | 新增专注记录（含字段校验；相同内容重复提交返回已有记录，不重复入库） |
| GET | `/api/stats/summary` | 是 | 统计汇总：总次数、总分钟、今日次数、今日分钟、连续天数 |

- 统一响应格式：`{"code": 0, "message": "ok", "data": {...}}`，失败时 HTTP 状态码与 `code` 一致。
- 鉴权方式：请求头 `Authorization: Bearer <token>`，缺失 / 过期 / 篡改均返回 401。
- 账号规则：用户名 3-20 位（中文 / 字母 / 数字 / 下划线），密码 6-32 位；密码以 `pbkdf2_hmac` 加盐哈希存储，不存明文。

---

## 五、文档索引

| 文档 | 说明 |
| --- | --- |
| [交付物/开发文档-考核版.md](交付物/开发文档-考核版.md) | 考核版开发文档（Markdown） |
| [交付物/开发文档-考核版.pdf](交付物/开发文档-考核版.pdf) | 考核版开发文档（PDF） |
| [答辩应对文档-考核版.md](答辩应对文档-考核版.md) | 答辩问答应对（考核版） |
| [miniprogram/README.md](miniprogram/README.md) | 小程序端功能与目录详细说明 |
| [miniprogram/导入后操作指引.md](miniprogram/导入后操作指引.md) | 零基础导入 / 运行操作指引 |

其他可参考文档：根目录 `答辩讲稿.md`、`答辩讲稿-架构与选型.md`、`答辩基础题-逐文件夹代码逻辑.md`、`答辩-文件夹功能与四件套协作.md`，以及 `backend/README.md`、`交付物/开发文档.md`、`交付物/开发文档.pdf`、`交付物/开发者文档.pdf`。

---

## 六、作者信息

| 项目 | 内容 |
| --- | --- |
| 作者 | valid646（GitHub） |
| 学号 | 【待确认：学号】 |
| 班级 | 【待确认：班级】 |
| 课程 | 【待确认：课程名称】 |
| 仓库地址 | <https://github.com/valid646/foucus-todo> |
