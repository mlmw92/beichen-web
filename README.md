# 北辰 Web 前端

北辰运维平台的前端工程（Vue 3 + Vite），与 `beichen-server` 独立演进。

## 与 Server 的关系

- 开发态：`vite` 把 `/api` 与 `/ws` 代理到 `http://localhost:18080`（beichen-server 默认端口）。
- 生产态：`npm run build` 产出 `dist/`，由 beichen-server 按 `server.yaml` 的 `webDir` 从磁盘托管，不内嵌进 jar。

## 常用命令

```bash
npm ci          # 安装依赖（package-lock.json 为准）
npm run dev     # 开发服务器，http://localhost:5173
npm run build   # 生成 src/version.js 并构建到 dist/
npm test        # Vitest 单元测试
```

版本号来自仓库根目录 `VERSION`，由 `scripts/gen-version.mjs` 写入 `src/version.js`（该文件不入库）。

## 兼容性约定

以下标识与 beichen-server / 历史数据约定绑定，**不要随品牌改名**：

- 登录 Cookie：`yingzhao_token`
- localStorage 键与自定义事件：`yingzhao_*`、`yingzhao:*`

它们沿用英招时期的命名，改名会导致既有会话与用户偏好失效。
