# 家庭情绪交互系统 MVP

一个实时检测有害语言并提供反馈的家庭情绪交互系统。系统通过 ESP32-S3 设备采集音频，实时识别有害语句，并通过振动提醒家长注意沟通方式。

## 功能特性

### 核心功能
- **实时音频处理**: 通过 WebSocket 接收设备音频流
- **腾讯云实时 ASR**: 使用腾讯云实时语音识别服务，准确识别语音内容
- **双层有害语检测**:
  - 关键词快速检测（14个常见有害词汇）
  - LLM 智能分析（使用 Gemma 2 27B 模型深度理解语义和上下文）
- **智能反馈**: 根据有害程度（1-5级）发送不同强度的振动指令
- **离线分析**: 会话结束后使用腾讯云录音文件识别 + 说话人分离
- **用户认证**: JWT 令牌认证，支持用户注册、登录和权限管理
- **Web 管理界面**: 查看会话列表和详情，高亮显示有害语句

### 技术亮点
- ✨ **实时 + 离线双重处理**：实时提醒 + 事后精确分析
- 🧠 **AI 驱动**：LLM 深度理解语义，避免误判
- 🔒 **安全认证**：JWT 身份验证，保护用户隐私
- 📊 **说话人分离**：自动区分家长和孩子的对话

## 技术栈

### 后端
- **FastAPI**: 高性能 Web 框架
- **WebSocket**: 实时双向通信
- **SQLite**: 轻量级数据库
- **SQLModel**: ORM 框架
- **Python 3.10**: 编程语言

### 前端
- **React 18**: UI 框架
- **Vite**: 构建工具
- **React Router**: 路由管理

## 项目结构

```
info-tech/
├── backend/                 # 后端代码
│   ├── main.py             # FastAPI 应用入口
│   ├── config/             # 配置文件
│   │   └── settings.py     # 应用设置
│   ├── models/             # 数据模型
│   │   ├── db.py           # 数据库连接
│   │   ├── session_model.py    # Session 模型
│   │   └── utterance_model.py  # Utterance 模型
│   ├── ingest/             # 数据接入
│   │   ├── websocket_server.py # WebSocket 处理
│   │   ├── session_manager.py  # 会话管理
│   │   └── audio_writer.py     # 音频写入
│   ├── realtime/           # 实时处理
│   │   ├── realtime_asr.py     # 实时 ASR 钩子
│   │   └── harmful_rules.py    # 有害语检测规则
│   ├── offline/            # 离线处理
│   │   └── offline_worker.py   # 离线 ASR + 说话人分离
│   └── api/                # REST API
│       └── routes.py       # API 路由
├── frontend/               # 前端代码
│   ├── src/
│   │   ├── pages/          # 页面组件
│   │   │   ├── SessionsList.jsx    # 会话列表页
│   │   │   └── SessionDetail.jsx   # 会话详情页
│   │   └── api/            # API 调用
│   │       └── fetch.js    # 数据获取函数
│   ├── index.html          # HTML 入口
│   ├── vite.config.js      # Vite 配置
│   └── package.json        # 前端依赖
├── data/                   # 数据目录
│   └── audio/              # 音频文件存储
├── environment.yml         # Conda 环境配置
├── .gitignore              # Git 忽略文件
└── README.md               # 项目文档
```

## 快速开始

### 1. 创建 Conda 环境

```bash
# 创建并激活 Conda 环境
conda env create -f environment.yml
conda activate familymvp
```

或者手动创建：

```bash
# 创建环境
conda create -n familymvp python=3.10 -y
conda activate familymvp

# 安装依赖
pip install -r backend/requirements.txt
```

### 2. 启动后端服务

```bash
# 确保在项目根目录
cd E:\Innox-SZ\info-tech

# 启动 FastAPI 服务
python -m backend.main
```

后端服务将在 `http://localhost:8000` 启动

- API 文档: http://localhost:8000/docs
- WebSocket 端点: ws://localhost:8000/ws

### 3. 启动前端服务

打开新的终端窗口：

```bash
cd frontend

# 安装依赖（首次运行）
npm install

# 启动开发服务器
npm run dev
```

前端服务将在 `http://localhost:3000` 启动

### 4. 创建测试数据（可选）

为了快速体验系统功能，可以创建一些测试数据：

```bash
# 确保后端服务正在运行
# 在项目根目录运行
python backend/scripts/create_test_data.py
```

这将创建：
- 测试用户：`admin` / `admin123`
- 3个测试会话（包含有害语句和正常对话的示例）

### 5. 访问应用

打开浏览器访问: http://localhost:3000

**测试账号**：
- 用户名：`admin`
- 密码：`admin123`

## 数据库结构

### users 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | int | 主键 |
| username | string | 用户名（唯一）|
| email | string | 邮箱（唯一）|
| hashed_password | string | 密码哈希 |
| full_name | string | 姓名 |
| is_active | bool | 是否激活 |
| is_admin | bool | 是否管理员 |
| created_at | datetime | 创建时间 |

### sessions 表

| 字段 | 类型 | 说明 |
|------|------|------|
| session_id | string | 主键 |
| device_id | string | 设备 ID |
| start_time | datetime | 会话开始时间 |
| end_time | datetime | 会话结束时间 |
| audio_path | string | 本地音频文件路径 |
| harmful_count | int | 有害句子数量 |

### utterances 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string | 主键 |
| session_id | string | 外键 |
| start | float | 句子开始时间（秒）|
| end | float | 句子结束时间（秒）|
| speaker | string | "A" 或 "B" |
| text | string | 内容 |
| harmful_flag | bool | 是否有害 |

## WebSocket 协议

### 设备 → 后端（上行）

**开始会话：**
```json
{
  "type": "start_session",
  "device_id": "band001"
}
```

**音频数据：**
- 发送二进制音频帧（PCM 格式，16kHz，16-bit，单声道）

**结束会话：**
```json
{
  "type": "end_session"
}
```

### 后端 → 设备（下行）

**会话已开始：**
```json
{
  "type": "session_started",
  "session_id": "uuid"
}
```

**振动指令（检测到有害语）：**
```json
{
  "type": "vibrate",
  "pattern": 1
}
```

**会话已结束：**
```json
{
  "type": "session_ended",
  "session_id": "uuid"
}
```

## WebSocket 测试

可以使用以下工具测试 WebSocket：

### Python 客户端示例

```python
import asyncio
import websockets
import json

async def test_websocket():
    uri = "ws://localhost:8000/ws"

    async with websockets.connect(uri) as websocket:
        # 开始会话
        await websocket.send(json.dumps({
            "type": "start_session",
            "device_id": "test_device_001"
        }))

        response = await websocket.recv()
        print(f"Received: {response}")

        # 发送音频数据（示例）
        # audio_data = b"..." # 实际音频二进制数据
        # await websocket.send(audio_data)

        # 结束会话
        await websocket.send(json.dumps({
            "type": "end_session"
        }))

        response = await websocket.recv()
        print(f"Received: {response}")

asyncio.run(test_websocket())
```

### 使用 websocat 工具

```bash
# 安装 websocat
# Windows: scoop install websocat
# macOS: brew install websocat

# 连接到 WebSocket
websocat ws://localhost:8000/ws

# 然后发送 JSON 消息
{"type": "start_session", "device_id": "band001"}
```

## API 接口

### 认证 API

#### 用户注册

```
POST /api/auth/register
Content-Type: application/json

{
  "username": "testuser",
  "email": "test@example.com",
  "password": "password123",
  "full_name": "测试用户"
}
```

#### 用户登录

```
POST /api/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "admin123"
}
```

**响应示例：**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

#### 获取当前用户信息

```
GET /api/auth/me
Authorization: Bearer <access_token>
```

**响应示例：**
```json
{
  "id": 1,
  "username": "admin",
  "email": "admin@example.com",
  "full_name": "管理员",
  "is_active": true,
  "is_admin": true
}
```

### 会话 API

#### 获取会话列表

```
GET /api/sessions
```

**响应示例：**
```json
[
  {
    "session_id": "uuid",
    "device_id": "band001",
    "start_time": "2025-01-16T10:30:00",
    "end_time": "2025-01-16T10:35:00",
    "audio_path": "./data/audio/session.wav",
    "harmful_count": 3,
    "duration_seconds": 300
  }
]
```

### 获取会话详情

```
GET /api/sessions/{session_id}
```

**响应示例：**
```json
{
  "session_id": "uuid",
  "device_id": "band001",
  "start_time": "2025-01-16T10:30:00",
  "end_time": "2025-01-16T10:35:00",
  "harmful_count": 2,
  "duration_seconds": 300,
  "utterances": [
    {
      "id": "utt-uuid",
      "session_id": "uuid",
      "start": 0.0,
      "end": 3.5,
      "speaker": "A",
      "text": "你怎么这么没用",
      "harmful_flag": true
    },
    {
      "id": "utt-uuid-2",
      "session_id": "uuid",
      "start": 3.5,
      "end": 5.0,
      "speaker": "B",
      "text": "对不起",
      "harmful_flag": false
    }
  ]
}
```

## 有害语规则

当前系统检测以下关键词为有害语句：

- 没用
- 废物
- 滚出去
- 闭嘴
- 讨厌你
- 后悔生你
- 打死你
- 蠢
- 笨蛋
- 白痴
- 傻子
- 去死
- 滚
- 混蛋

可以在 `backend/realtime/harmful_rules.py` 中修改规则。

## 集成实际 ASR 服务

### 实时 ASR 集成

修改 `backend/realtime/realtime_asr.py`：

```python
# 示例：集成腾讯云实时 ASR
# 1. 安装腾讯云 SDK
# pip install tencentcloud-sdk-python

# 2. 在 RealtimeASR 类中实现实际 API 调用
async def send_audio(self, data: bytes):
    # 调用腾讯云 ASR API
    # ...
    pass
```

### 离线 ASR + 说话人分离集成

修改 `backend/offline/offline_worker.py`：

```python
# 示例：集成阿里云录音文件识别
# 1. 安装阿里云 SDK
# pip install alibabacloud_nls20180817

# 2. 在 OfflineProcessor 类中实现实际 API 调用
def _call_alibaba_asr(self, audio_path: str):
    # 调用阿里云 ASR API
    # ...
    pass
```

## 配置说明

### 环境变量

创建 `.env` 文件（可选）：

```bash
# 数据库
DATABASE_URL=sqlite:///./familymvp.db

# 音频存储路径
AUDIO_STORAGE_PATH=./data/audio

# WebSocket 配置
WS_HOST=0.0.0.0
WS_PORT=8000

# 实时 ASR API（根据实际服务配置）
REALTIME_ASR_API_KEY=your_api_key_here
REALTIME_ASR_ENDPOINT=https://asr.example.com

# 离线 ASR API（根据实际服务配置）
OFFLINE_ASR_API_KEY=your_api_key_here
```

## 开发指南

### 添加新的有害语规则

1. 编辑 `backend/realtime/harmful_rules.py`
2. 在 `HARMFUL_KEYWORDS` 列表中添加关键词
3. 或实现更复杂的检测函数替代 `is_harmful()`

### 添加新的 API 端点

1. 在 `backend/api/routes.py` 中添加新路由
2. 使用 `@router.get()` 或 `@router.post()` 装饰器
3. API 会自动出现在 `/docs` 文档中

### 修改前端样式

编辑 `frontend/src/index.css` 修改全局样式

## 部署说明

### 生产环境部署

1. **后端部署**：
```bash
# 使用 gunicorn + uvicorn worker
pip install gunicorn
gunicorn backend.main:app -w 4 -k uvicorn.workers.UvicornWorker -b 0.0.0.0:8000
```

2. **前端部署**：
```bash
cd frontend
npm run build
# 将 dist/ 目录部署到 Nginx 或其他静态文件服务器
```

3. **配置反向代理**（Nginx 示例）：
```nginx
server {
    listen 80;
    server_name your-domain.com;

    # 前端静态文件
    location / {
        root /path/to/frontend/dist;
        try_files $uri $uri/ /index.html;
    }

    # 后端 API
    location /api {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # WebSocket
    location /ws {
        proxy_pass http://localhost:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## 故障排查

### 后端无法启动

- 检查 Conda 环境是否激活: `conda activate familymvp`
- 检查依赖是否安装: `pip list`
- 检查端口 8000 是否被占用: `netstat -ano | findstr :8000`
- **遇到 `ModuleNotFoundError: No module named 'fastapi'` 错误**：说明安装依赖时使用的 pip 和 python 不是同一个解释器。解决方法：在项目根目录执行 `python -m pip install -r backend/requirements.txt`，注意使用实际运行后端的 python（例如 `C:\Espressif\tools\idf-python\3.11.2\python.exe`），确保依赖安装到同一个解释器，然后再执行 `python -m backend.main`

### 前端无法连接后端

- 检查后端是否运行: 访问 http://localhost:8000/api/health
- 检查 Vite 代理配置: `frontend/vite.config.js`
- 检查浏览器控制台错误信息

### WebSocket 连接失败

- 确认后端服务正在运行
- 检查防火墙设置
- 使用 websocat 或 Python 脚本测试连接

### 数据库错误

- 删除 `familymvp.db` 重新初始化
- 检查数据库文件权限

## 许可证

本项目为 MVP 演示版本，仅供学习和研究使用。

## 联系方式

如有问题，请通过 GitHub Issues 提交。

---

**注意**: 本系统为 MVP 版本，实时 ASR 和离线 ASR 功能需要集成实际的云服务 API。代码中已预留集成钩子，请根据实际使用的服务商 SDK 进行实现。
