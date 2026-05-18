Career Asset System

AI 驱动的本地化职业资产管理与简历生成系统。

支持：

* AI 简历解析
* 职业资产管理
* 原子经历沉淀
* 能力标签体系
* 项目经历管理
* JD 匹配
* PDF 简历导出
* 本地化 AI 配置

⸻

项目截图（建议补充）

建议后续在 README 中加入：

1. AI 简历解析页
2. 原子经历管理页
3. 简历编辑器
4. PDF 导出效果
5. 能力标签体系

⸻

核心功能

1. AI 简历解析

支持上传 PDF 简历，通过 OpenAI Compatible API 自动解析：

* 工作经历
* 核心成果
* 原子经历
* 项目经历
* 能力标签
* 结果标签

并自动导入本地职业资产库。

⸻

2. 职业资产管理

支持：

* 个人信息管理
* 教育经历管理
* 工作经历管理
* 核心成果管理
* 原子经历管理
* 能力标签配置
* 结果标签配置

所有数据默认本地存储，无需数据库。

⸻

3. 原子经历体系

支持：

* 原子经历沉淀
* 能力标签关联
* 项目经历归属
* 项目与关键工作混合展示
* 简历模块化复用

⸻

4. 智能简历生成

支持：

* 模块化简历编辑
* 项目经历 + 关键工作混合展示
* 自定义简历结构
* PDF 导出
* HTML/PDF 双渲染

⸻

5. 本地化 AI 配置

支持 OpenAI Compatible API：

* OpenAI
* DeepSeek
* OpenRouter
* MiniMax
* Moonshot
* SiliconFlow

特点：

* API Key 本地存储
* 不依赖云数据库
* 不上传用户数据
* 支持自定义 Base URL 与 Model

⸻

技术栈

前端：

* React
* TypeScript
* Vite
* Framer Motion

PDF：

* @react-pdf/renderer
* html2canvas

AI：

* OpenAI Compatible Chat Completions API

数据存储：

* localStorage

⸻

本地启动

1. 安装依赖

npm install

⸻

2. 启动前端

npm run dev

⸻

3. 启动 PDF 服务

npm run pdf:server

⸻

4. 同时启动前后端

npm run start:all

⸻

项目特点

* 本地优先（Local First）
* AI 驱动职业资产沉淀
* 面向长期职业复利
* 可扩展的能力标签体系
* 原子化简历资产管理
* 非 SaaS 化设计

⸻

Roadmap

* AI 简历解析
* PDF 简历导出
* JD 匹配
* 原子经历系统
* 项目经历体系
* 多模板简历
* AI 原子经历优化
* 多语言简历
* 云同步（可选）

⸻

License

MIT