# 🤖 AI Agent 引擎与技能全景看板 (AI Agent Explorer)

一个专为解决“电脑中 AI 工具太多、生态技能混杂、理不清资产”而打造的 **纯只读、可视化本地 AI 资产看板**。

> v1.2：新增跨 Agent 技能注册表、机器可读 manifest、低 Token 查询接口，以及 JSON / Markdown / `llms.txt` 导出。

## 🌟 核心特色

1. **通俗易懂的大白话分类**：
   - 💻 **AI 智能编程 IDE**: Google Antigravity, Cursor, 字节跳动 Trae 等
   - 🤖 **自主 Agent / 命令行工具**: Claude Code, Codex 等
   - 🧩 **编辑器 AI 编程插件**: 腾讯 Qoder, 智谱 CodeGeeX, GitHub Copilot 等
   - 💬 **桌面/综合智能助手**: 月之暗面 Kimi, 字节跳动豆包 等
   - 🧠 **深度推理 Agent**: DeepSeek Harness 等
   - 📦 **多智能体编排开发库**: Python Conda / Multi-Agent 生态
2. **纯只读浏览模式**：
   - 100% 安全，绝无删除、修改文件风险，纯用于帮您梳理和看清资产。
   - Web 服务仅监听 `127.0.0.1`，打开目录功能只接受当前扫描结果中的路径。
3. **技能与能力深度透视**：
   - 点击任意卡片，即时查看它拥有哪些**扩展技能包 (Skills)**、**外部外挂工具 (MCP/Tools)** 以及**核心功能**。
4. **一键定位文件夹**：
   - 每一款 AI 的配置目录或安装路径，均可一键在 Windows 资源管理器中打开。
5. **双模操作**：
   - 🌐 **Web 现代可视化仪表盘**: 支持动态分类筛选、实时搜索、一键导出 Markdown 报告。
   - 💻 **终端 CLI 报告**: 运行 `node src/cli.js` 快速打印命令行分析清单。
6. **离线可用界面**：
   - 不再依赖 Google Fonts 或外部图标 CDN，断网时也能完整加载。
7. **跨 Agent 技能注册表**：
   - 统一扫描 Codex、Claude Code 与 Antigravity 的个人技能、系统技能和插件技能。
   - 为每项技能输出稳定的调用名、来源平台、类型、本机路径与内容哈希。
   - 支持按任务关键词查询，让 Agent 只加载真正相关的技能，减少上下文占用。
8. **机器可读导出**：
   - 完整 JSON manifest：适合程序读取、备份和本机 Agent 共享。
   - 紧凑 `llms.txt`：适合直接放进 Agent 上下文。
   - Markdown：适合审阅、归档和人工分享。

---

## 🚀 启动与使用方式

### 方式一：双击启动
双击项目根目录下的 `start-dashboard.bat`，即可自动打开浏览器并启动看板。

### 方式二：命令行启动
```bash
cd "AI技能与Agent查找工具"
node src/server.js
```
然后在浏览器中访问: **[http://localhost:3790](http://localhost:3790)**

### 方式三：纯终端命令行查看
```bash
node src/cli.js
```

---

## 🧠 给 AI Agent 使用

### 最省 Token：按任务查询

服务启动后，让 Agent 请求：

```text
http://127.0.0.1:3790/api/skills/search?q=前端动画&platform=codex&limit=12
```

返回值包含匹配技能和一段可直接放入上下文的 `context`。Agent 应先查询，再读取被选中技能的 `SKILL.md`，避免把全部技能说明塞入提示词。

常用参数：

- `q`：任务关键词，支持中英文和连续中文词组。
- `platform`：可选，例如 `codex`、`claude_code`、`antigravity`。
- `limit`：返回 1–200 项，默认 20。
- `paths=0`：移除本机路径，适合对外分享。
- `all=1`：同时返回 MCP、规则和非技能能力；默认查询只返回 Agent 可调用技能。

### 完整 manifest

```text
GET http://127.0.0.1:3790/api/skills/manifest
GET http://127.0.0.1:3790/api/skills/manifest?paths=0
```

manifest 使用 `ai-skill-manifest` schema，包含：

- `callName`：Agent 应使用的精确调用名称。
- `platform`：技能属于哪个 Agent 生态。
- `kind`、`package`：技能类型和来源包。
- `invocable`：该项目是否有可执行的技能指令或明确调用入口。
- `skillFile`、`contentHash`：本机定位与内容一致性校验。

### 下载与 CLI 导出

```text
GET /api/skills/export?format=json
GET /api/skills/export?format=markdown&paths=0
GET /api/skills/export?format=llms
```

```powershell
node src/cli.js --export json --out AI-Skills.json
node src/cli.js --export llms --query "前端动画" --platform codex --no-paths
node src/cli.js --export markdown --no-paths --out AI-Skills.md
```

默认 CLI 只向终端输出；只有显式提供 `--out` 时才会写入文件。

## 平台说明

注册表解决的是“发现和精确识别”。它不会把某个平台独有的技能自动安装到另一个平台。Agent 可以读取清单并定位兼容的 `SKILL.md`；需要跨平台复制或安装时，仍应使用各平台的官方安装流程。

## 隐私

完整 manifest 默认包含本机绝对路径，便于本机 Agent 精确读取。对外发送文件或链接前使用 `paths=0` 或 CLI 的 `--no-paths`。服务继续只监听 `127.0.0.1`，不会把扫描结果上传到外部。
