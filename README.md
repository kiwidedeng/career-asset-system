# Career Asset System

一个本地优先的职业资产管理系统，用于结构化管理个人经历，并根据不同岗位快速生成定制化简历。

## 为什么做这个系统

当工作经历越来越多之后，针对不同岗位反复修改简历会变得非常低效。

很多经历本质上是重复的，只是在不同岗位里需要强调不同的重点。

所以我尝试把自己的经历做成一种“原子化管理”的形式，再通过能力标签、结果标签和岗位匹配规则，去灵活组合生成不同版本的简历。

这个系统也是我第一次通过 AI + Cursor 的方式完整做出来的产品，目前仍在持续迭代中。

---

## 产品截图

### 数据管理

![数据管理](./screenshots/data-management.png)

### 原子经历填写

![原子经历填写](./screenshots/atomic-editor.png)

### 原子经历选择

![原子经历选择](./screenshots/atomic-selection.png)

### JD 信息解析

![JD 信息解析](./screenshots/jd-parser.png)

### 简历生成编辑

![简历生成编辑](./screenshots/resume-builder.png)

### 简历模板展示

![简历模板展示](./screenshots/resume-template.png)

---

## 核心能力

- 个人职业资产管理
- 原子经历拆分与管理
- 能力标签 / 结果标签体系
- 基于岗位 JD 的原子经历匹配
- 多版本简历快速生成
- 简历拖拽编辑
- PDF 导出
- JSON 数据备份与恢复
- 本地优先的数据管理方式

---

## 系统结构

所有数据默认存储在浏览器本地 localStorage 中。

系统目前主要分为三部分：

### 数据管理

用于维护：

- 个人信息
- 工作经历
- 核心成果
- 原子经历
- 标签配置
- 教育经历

### 工具

目前包含：

- 简历生成器

### 备份

支持：

- JSON 导出
- JSON 导入恢复

---

## 本地启动

**普通使用推荐执行 `npm run start:all`**：一条命令同时启动 Vite 前端与 PDF 导出服务（Puppeteer），即可在浏览器里完整使用系统（含 PDF 导出）。

首次克隆后建议按顺序执行：

```bash
npm install
npm --prefix server install
npm run start:all
```

然后在浏览器打开：

```text
http://localhost:5173
```

### 分别启动（可选）

以下脚本仍会保留，便于你只跑前端或只调试 PDF 服务：

- `npm run dev`：仅启动 Vite 前端。
- `npm run pdf:server`：仅启动 PDF 导出服务（`server` 目录）。

### PDF 服务与 Chrome 路径

项目使用 Puppeteer 在本地生成 PDF。若本机 Chrome 路径与默认不一致，可在启动 PDF 服务或一键启动时通过环境变量指定，例如：

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run start:all
```

或仅启动 PDF 服务时：

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run pdf:server
```

---

## Demo 数据

项目提供了一份 demo 数据：

`public/demo-career-asset-backup.json`

你可以在系统“备份”页面中导入体验。

---

## 自定义匹配规则

岗位匹配规则位于：

`src/config/matchRules.json`

你可以根据自己的行业、岗位和经历自由修改。

---

## 技术栈

- React
- TypeScript
- Vite
- TailwindCSS
- Puppeteer

---

## 当前阶段

当前项目仍然是一个持续迭代中的本地 MVP。

后续会继续优化：

- 原子经历管理
- 标签体系
- 简历匹配逻辑
- 能力可视化
- 开源体验

欢迎一起交流和提建议。