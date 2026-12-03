---
name: learning-style
description: 零基础学习者。教学方式、当前进度、实际执行路线。
metadata:
  type: user
  project: ai-interview-platform
  updated: 2026-12-03
---

# 项目记忆（当前进度）

> 这是**唯一**的进度真相来源。其他 day 文件是历史记录，勾选可能过期。

---

## 用户背景

纯新手，零数据库和后端基础。在学习 AI 面试训练平台的全栈开发。

## 教学方式（必须遵守）

- 一步一步来，不跳步，不合并多个步骤
- 写代码前先解释「这层是干什么的」
- 餐厅比喻：Controller=服务员，Service=厨师，Repository=采购员
- 让用户自己做决定，引导思考，不直接给答案
- 让用户用自己的话复述概念来确认理解
- **2026-12-03 起：用户要求「给提示 + 自己手敲代码」**
  - 给骨架、字段说明、关键 API，不直接写完整文件
  - 用户写完代码后帮 review
  - 用户自己执行 `git add` / `git commit`，不要代为提交
- 每天学完记录到 `docs/84-days/week-01-database/{天数}/`

## 用户目前的理解水平

- 「Prisma 是数据库的中介 / 翻译官」
- 「Controller 只调 Service → Service 处理逻辑调 Repository → Repository 处理数据」
- 「400 是业务规则不通过，500 是服务器内部错误」
- 「一对多关系：外键放在'多'的那张表里」
- 「DTO 是数据库格式和前端格式之间的翻译」
- 会写基础 SQL：SELECT / WHERE / ORDER BY / JOIN / LEFT JOIN / GROUP BY / COUNT
- 知道 `COUNT(*)` 和 `COUNT(列)` 的区别

## 技术栈

| 项目 | 版本 / 说明 |
|---|---|
| Next.js | 16.2.7（App Router） |
| React | 19.2.4 |
| Prisma | 7.8.0 + `@prisma/adapter-libsql`（SQLite） |
| 数据库 | SQLite（`dev.db`），`DATABASE_URL` 在 `.env` |
| 状态管理 | Zustand 5 + persist（localStorage） |
| AI | OpenRouter（主模型 ERNIE free）+ 模型降级链 |
| RAG | ChromaDB / LangChain |

## 数据库表（5 张）

```
User             用户
Resume           简历
InterviewSession 面试会话
Message          面试消息
JobDescription   JD（2026-12-03 新增）
```

## 已落库 + 前端已接数据库

| 功能 | API | 前端 |
|---|---|---|
| 注册 / 登录 / 查用户 | `/api/auth/*` | ✅ |
| 简历上传分析 / 列表 / 详情 / 删除 | `/api/interview/analyze-resume`、`/api/resumes` | ✅ ResumeSync |
| 面试创建 / 列表 / 详情 / 完成 / 删除 | `/api/interview/start`、`/api/interviews`、`/api/interview/[id]` | ✅ |
| 面试消息（每轮 user + ai） | `/api/interview/chat` | ✅ |
| JD 分析 / 列表 / 删除 | `/api/interview/analyze-jd`、`/api/jds` | ✅ InterviewDataSync |

## 还在 localStorage（待迁移）

| 数据 | localStorage key |
|---|---|
| 面试复盘 reviews | `ai-interview-storage` |
| 错题本 errorBook | `ai-interview-storage` |
| 主聊天 conversations | `ai-chat-storage` |
| Playground 模板 / 历史 | `playground-storage` |

> `resumes` / `jds` / `sessions` 虽然也 persist，但现在只是缓存，数据库是唯一数据源。

## 半迁移的坑（数据在库但有遗漏）

1. 面试开场白只在前端，没入库
2. 「进行中」状态没写库，数据库一直 `preparing`，完成时才 PATCH
3. 报告只存总分 `score Int`，评分维度 `dimensions` 没落库
4. 仪表盘 stats 仍由前端 store 计算，不是数据库聚合

## AI 相关（2026-12-03 修复）

- 真实故障：外部环境注入的 `DEEPSEEK_API_KEY` 覆盖了 `.env.local` 的 OpenRouter key → 401；旧 qwen 模型下线 → 404
- 现在优先读 `AI_API_KEY`
- 模型降级链：`DEEPSEEK_MODEL` → Gemma → Nemotron → openrouter/free（`src/lib/ai/client.ts`）
- 流式接口暂未接降级链
- 免费模型会 429，属于正常现象

## 实际执行路线（已偏离原 84 天计划）

原计划 Week 1 已走完，原 Week 2 是「API + 认证」。当前改为先把数据全部迁完、再换 Postgres、最后用 Spring Boot 重写后端。

```
第 1 步：迁完剩余实体（当前）
  ① 复盘 reviews          ← 进行中
  ② 错题本 errorBook
  ③ 主聊天 chat（Conversation + ChatMessage）
  ④ Playground
  ⑤ 补 4 个半迁移的坑 + 统计改数据库聚合

第 2 步：SQLite → PostgreSQL
  只换数据库，不换框架；验证所有 API

第 3 步：Spring Boot 重写后端
  auth → resume → interview/message → AI
  数据库直接连 Postgres
```

## 已理解的核心概念

- 三层架构、BusinessError、权限校验
- 一对多关系、外键、级联行为（删除简历会让面试 resumeId 变 NULL）
- DTO 转换：ISO 字符串 ↔ 毫秒、Int ↔ string、Json 字段命名
- 数据库是唯一数据源，localStorage 只能是缓存
- `prisma db push` / `prisma generate` 之后必须**重启 dev server**
- `finally` 保证业务事实落库（面试结束不因报告失败而丢失）
