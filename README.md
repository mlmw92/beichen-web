# 北辰 Web 前端

北辰运维平台的 Web 前端工程，技术栈为 **Vue 3 + Vite + Element Plus + ECharts**，与 `beichen-server`、`beichen-agent` 独立演进。

## 与 Server 的关系

- **开发态**：`vite` 将 `/api` 与 `/ws` 代理到 `http://localhost:18080`（beichen-server 默认端口）。
- **生产态**：`npm run build` 产出 `dist/`，由 beichen-server 按 `server.yaml` 的 `webDir` 从磁盘托管，不内嵌进 jar。
- **路由**：使用 hash 模式（`createWebHashHistory`），部署到任意静态目录都不需要额外的 rewrite 规则。
- **鉴权**：登录后 token 存在 Cookie / localStorage，前端路由守卫仅做体验层拦截，真正的权限与数据范围校验以服务端为准。

## 功能模块

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| 系统概览 | `/` | 值班台首页：主机、中间件、容器、告警与拨测总览，支持区块显隐 |
| 主机列表 / 详情 | `/hosts`、`/node/:name` | 主机状态、资源指标、进程/网络/磁盘、告警与节点操作入口 |
| 中间件监控 | `/middleware` | MySQL、Redis、Nginx、Kafka、MongoDB 等实例指标与拓扑 |
| 容器与工作负载 | `/container` | K8s 工作负载、Pod、事件与容器日志（只读） |
| 集中日志 | `/logs` | 基于 VictoriaLogs 的日志检索、来源筛选与字段过滤 |
| 服务拨测 | `/dialtest` | HTTP / HTTPS / TCP / ICMP 探测任务与最近结果 |
| 指标浏览 | `/metrics/explore` | 指标目录、趋势查询与导出 |
| 自定义仪表盘 | `/system/dashboards` | 组合指标曲线，支持拖拽排序与半宽/全宽 |
| 资产台账 | `/assets` | 主机、中间件、K8s 资产统一台账，KPI 卡片可点击下钻 |
| 关系视图 | `/assets/topology` | 资产关系总览聚合与关系图，支持筛选、缩放、全屏与导出 |
| 配置项模型 | `/assets/model` | 资产类型字段模型维护 |
| 配置巡检 | `/inspect` | 配置快照对比与标杆合规偏差 |
| 节点操作 | `/ops` | 白名单动作下发、回执与审计 |
| 审批中心 | `/approvals` | 高风险动作双人复核 |
| 告警中心 | `/alerts` | 活跃告警、事件、规则与抑制策略，概览卡片支持下钻 |
| 智能分析中心 | `/intelligence` | 只读辅助分析，受功能开关控制 |
| 通知配置 | `/notify` | 邮件、Webhook 等告警通知渠道 |
| 巡检报告 | `/report` | 日报 / 周报 / 月报生成与导出 |
| 安全中心 | `/security` | 入侵防御、基线合规、文件完整性与安全事件 |
| 操作审计 | `/audit` | 登录与管理操作追溯 |
| 系统设置 | `/system/settings` | 品牌、告警管道、自监控、数据保留、AI 助手、功能开关等 |
| 版本升级 | `/system/upgrade` | 上传 Agent 升级包并应用到 CDN |
| 用户 / 角色 | `/system/users`、`/system/roles` | 账号、角色权限与数据范围管理 |
| 个人中心 | `/system/profile` | 个人信息与修改密码 |
| 大屏 | `/screen` | 可视化大屏 |
| 对外状态页 | `/status` | 免登录状态页，仅读取公开接口 `/api/v1/status` |

全局能力：

- **AI 运维机器人**（右下角）：页面加载时展示健康概览气泡，点击「查看完整分析」打开 AI 分析弹窗（结论横幅、健康分、主机/告警/拨测指标卡、P0/P1/P2 处理建议、完整诊断原文）；支持复制报告、重新分析，并可继续追问进入问答面板。
- **页面说明框**：各菜单页顶部由 `PageHeader` 自动展示「说明」提示块，内容集中在 `src/config/pageGuides.js`。
- **主题切换**：支持极光蓝（默认）、星云青绿、星河紫三套主题，通过 `body[data-theme]` 切换。

## 目录结构

```text
beichen-web/
├── index.html
├── package.json
├── vite.config.js           # 构建、开发代理与 Vitest 配置
├── VERSION                  # 前端版本号来源
├── scripts/
│   └── gen-version.mjs      # 生成 src/version.js（不入库）
├── design/                  # 设计稿与原型 HTML（仅参考）
└── src/
    ├── main.js
    ├── App.vue
    ├── api/                 # HTTP 封装与接口定义（http.js）
    ├── assets/              # 全局样式与主题变量（style.css）
    ├── charts/              # ECharts 初始化与 option 工具
    ├── components/          # 页面与业务组件（按领域分子目录）
    │   ├── ai/              # AI 机器人、分析弹窗、问答面板与数据模型
    │   ├── alert/           # 告警卡片、过滤与影响分析
    │   ├── asset/           # 资产台账、关系视图、模型、巡检
    │   ├── common/          # PageHeader、Sparkline 等通用组件
    │   ├── dashboard/       # 自定义仪表盘
    │   ├── overview/        # 系统概览区块
    │   ├── settings/        # 系统设置各子页
    │   └── ...              # mysql/redis/nginx/k8s 等领域组件
    ├── composables/         # useAuth、useModules 等组合式函数
    ├── config/              # pageGuides.js（页面说明）、features.js
    ├── layouts/             # MainLayout 等布局
    ├── metrics/             # 指标定义与查询辅助
    ├── modules/             # catalog.js 功能模块与路由映射
    ├── router/              # 路由表、守卫与 chunk 失效自动刷新
    └── utils/               # Markdown 渲染等工具
```

## 常用命令

```bash
npm ci             # 按 package-lock.json 安装依赖
npm run dev        # 开发服务器，http://localhost:5173
npm run build      # 生成 src/version.js 并构建到 dist/
npm test           # Vitest 单元测试（src/**/*.test.js）
npm run version:sync  # 仅同步 VERSION 到 src/version.js
npm run preview    # 本地预览构建产物
```

版本号来自仓库根目录 `VERSION`，由 `scripts/gen-version.mjs` 在构建前写入 `src/version.js`（该文件不入库）。`npm test` 也会先执行 `pretest` 同步版本。

## 开发约定

### 页面说明

- 每个菜单页顶部使用 `components/common/PageHeader.vue`，说明内容按路由 `name` 配置在 `src/config/pageGuides.js`。
- 每条说明包含 `title`、`summary`、`points`，回答「功能是什么、数据从哪来、怎么用/注意什么」。
- `PageHeader` 会读取当前路由名自动匹配说明；说明标题与页头标题相同时自动隐藏，避免重复。新增菜单页时同步在 `pageGuides.js` 补一条，并在 `PageHeader.test.js` 的路由清单中登记。

### 权限与功能开关

- 路由 `meta.perm` 由 `router/index.js` 守卫检查；模块开关通过 `modules/catalog.js` 的 `moduleKeyForRoute` 映射判断，无权限或模块关闭时深链会回首页。
- 前端隐藏按钮只是体验，**服务端校验才是边界**；新增权限点时同步 `src/api`、页面门控与后端权限模型。
- 功能模块开关由 `src/modules/catalog.js` 与 `useModules` 驱动，可在「系统设置 → 功能开关」中维护。

### 主题与样式

- 主题令牌定义在 `src/assets/style.css` 的 `:root` 与 `body[data-theme]` 中，包含表面层级（`--s0`~`--s3`）、文本（`--t1`~`--t3`）、语义色（`--ok`/`--warn`/`--danger`/`--info`）等。
- 页面与组件优先使用 CSS 变量，不要硬编码主题色；浮层/弹窗需要与卡片拉开层次时使用更高一级表面色（如 `--s3`）和 `--bd-hi` 描边。
- 页面文案、注释使用中文，代码标识符保留英文。

### 测试

- 使用 Vitest + jsdom + `@vue/test-utils`，测试文件与被测组件同目录，命名为 `*.test.js`。
- `vite.config.js` 中将 `element-plus` 设为 `server.deps.inline`，避免 Node 原生 ESM 互操作导致表单校验静默失效。
- ECharts 相关测试需 mock `echarts` 或 `charts/echarts`；组件依赖路由时，测试中通过自定义 Vue plugin 注入 `$route`（`global.mocks` 不生效）。
- 改动后至少运行对应测试与 `npm test`，构建前再执行 `npm run build`。

### AI 助手

- 入口在 `components/ai/AiRobot.vue`，分析弹窗为 `AiAnalysisModal.vue`，健康分、优先建议与报告文本的纯逻辑在 `analysisModel.js`。
- 后端 `/api/v1/ai/analysis` 返回 `summary`、`model` 与结构化 `stats`：
  - `hosts`：`total`、`online`、`offline`、`offlineHosts`
  - `alerts`：`total`、`critical`、`warning`、`info`、`top`
  - `dial`：`total`、`down`、`downNames`
- 旧接口未返回 `stats` 时，气泡自动回退为文字摘要，不渲染图表与建议卡片。

### 构建与部署

1. 确认 `VERSION` 需要更新时先改版本号。
2. 执行 `npm test` 与 `npm run build`，产物在 `dist/`。
3. 部署时备份目标 `webDir`（如 `/etc/monitor-server/web`），清空后解压/复制 `dist/` 内容即可；静态资源替换无需重启 beichen-server。
4. 部署后确认入口 `index.html` 引用了新的 `assets/index-*.js`。

## 本地存储与事件约定

前后端统一使用 `beichen` 前缀，不再沿用旧命名：

- 登录 Cookie：`beichen_token`
- localStorage 键：`beichen_token`、`beichen_theme`、`beichen_principal`、`beichen_brand`、`beichen_dashboards`、`beichen_dash_active`、`beichen_user`、`beichen-pinned-pages`、`beichen-cmdk-recent` 等
- 自定义事件：`beichen:theme-changed`、`beichen:refresh`
- 打印用 DOM 节点 id：`__beichen_print_head`
