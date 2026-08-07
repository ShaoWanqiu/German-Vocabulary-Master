# 🇩🇪 German Vocabulary Master

一款基于 **AI 驱动的德语词汇学习平台**，专为德语专业学生（专八/高级水平）打造。

通过 **AI 智能助记、语音朗读与高效闪卡系统**，帮助学习者高效攻克高级德语词汇。

## 🛠️ 部署指南

### 1. 配置环境变量

在 `backend` 目录下创建 `.env` 文件，并填入以下内容：

```env
OPENROUTER_API_KEY=你的_API_KEY_在这里
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=deepseek/deepseek-chat
```

其中 `OPENROUTER_MODEL` 可以根据需要替换为其他模型。

> ⚠️ 请勿将 `.env` 文件或 API Key 提交到 GitHub。

### 2. 后端部署

确保你已进入 `backend` 目录：

```bash
cd backend
```

安装依赖：

```bash
pip install -r requirements.txt
```

启动 FastAPI 服务：

```bash
uvicorn main:app --reload
```

默认端口为 `8000`：

```text
http://127.0.0.1:8000
```

FastAPI API 文档：

```text
http://127.0.0.1:8000/docs
```

#### 📄 词汇数据

`read_pdf.py` 用于将：

```text
德语专八词汇大全2020版.pdf
```

转换为：

```text
german_vocab.csv
```

### 3. 前端部署

在前端项目目录中运行：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

启动后根据终端显示的地址访问前端页面。

## ⌨️ 快捷键指南

| 快捷键 | 功能 |
|---|---|
| `Space` | 翻转卡片 |
| `E` | 查看例句与拓展 |
| `L` | 标记为已掌握 |
| `S` | 加入生词本 |
| `← / →` | 切换前后单词 |

## ⚙️ 技术栈

- **后端：** Python, FastAPI, SQLite, gTTS (Google Text-to-Speech)
- **前端：** React, Tailwind CSS, Vite
- **AI 接口：** OpenRouter (DeepSeek)
