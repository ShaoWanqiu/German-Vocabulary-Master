# 🇩🇪 German Vocabulary Master

基于 **AI 驱动的德语词汇学习平台（支持 PWA）**，包含专八词库、闪卡复习、语音朗读与自定义生词管理。

- **线上地址**：`https://german-vocabulary-master.vercel.app`
- **PWA 安装**：iPhone (Safari) 点分享 → **添加到主屏幕**；Android (Chrome) 点 `⋮` → **安装应用**
- **冷启动说明**：Render 免费实例休眠后首次请求可能需 30～60 秒，点“重试”即可

## 核心功能

- **分类与交叉筛选**：待学习、已掌握、我的生词本、**自定义生词**。自定义词条始终保留在「自定义生词」中，标记已掌握或收藏后也会同步出现在对应分类
- **自定义生词 CRUD**：支持新增、编辑、删除（列表页与闪卡页均可操作），与词库共用 `word`、`pos_meaning`、`article`、`conjugation` 结构
- **AI 纠错与补全**：支持自动补全空白字段（保留手填内容）、纠错提示及义项 `+/-` 同步调整释义与例句
- **AI 助记**：支持生成词汇联想、记忆技巧与拓展内容，提升记忆效率

## 技术栈

- **前端**：React, Tailwind CSS, Vite, PWA
- **后端**：FastAPI, MongoDB Atlas, gTTS
- **AI**：OpenRouter (DeepSeek)
- **部署**：Vercel（前端）、Render（后端）

## 本地开发

需开两个终端（建议先建开发分支再改代码）：

### 1. 环境变量

`backend/.env`：

```env
OPENROUTER_API_KEY=your_api_key
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=deepseek/deepseek-chat
MONGODB_URI=your_mongodb_uri
MONGODB_DB=your_database_name
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

`frontend/.env.local`：

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

> 本地建议用独立的 `MONGODB_DB`（如 `german_vocab_dev`），避免污染线上库。

### 2. 启动服务

```bash
# 后端
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

```bash
# 前端
cd frontend && npm install && npm run dev
```

验证：`/health`、`/docs`（后端）与 `http://127.0.0.1:5173`（前端）。PWA 打包预览可用 `npm run build && npm run preview`。

## 关键接口

- `GET /api/vocab`、`PATCH /api/vocab/favorite`、`PATCH /api/vocab/learned`、`POST /api/vocab/reset`、`POST /api/vocab/tts`
- `POST / PUT / DELETE /api/vocab/custom`：自定义生词增删改
- `POST /api/vocab/custom/autofill`：AI 补全、纠错与备选义项

## 辅助脚本

- `read_pdf.py`：提取 PDF 生成 `german_vocab.csv`
- `migrate_mongodb.py`：导入/同步之前本地数据库到 MongoDB（执行前核对库名）
- `generate_icons.py`：生成 PWA 图标与 `manifest.webmanifest`

## 部署（Render + Vercel）

- **Render（后端）**：配置上述环境变量，`CORS_ORIGINS` 填前端域名（不带末尾 `/`），检查 `/health`
- **Vercel（前端）**：Root Directory 设为 `frontend`，Build Command 为 `npm run build`，Output Directory 为 `dist`；环境变量设 `VITE_API_BASE_URL=https://<service>.onrender.com`（不带末尾 `/` 和 `/api`）

## 快捷键

| 按键 | 功能 |
|---|---|
| `Space` | 翻面 |
| `E` | 例句与拓展 |
| `L` | 标记已掌握 |
| `S` | 加入生词本 |
| `← / →` | 上/下一个 |
