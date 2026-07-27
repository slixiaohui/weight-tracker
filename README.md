# 体重记录

手机优先的体重记录 web app。记录 → 折线图 → BMI 与目标进度，数据存 Cloudflare D1，多设备共享。

`wrangler deploy` 之后地址形如 `https://<worker-name>.<account-subdomain>.workers.dev`。
本仓库不写出实际部署地址——见下面「安全模型」。

## 功能

- 记录每次称重（日期 + 体重），不要求每天都称；同一天可以记多条
- 折线图按**真实日期**做横轴刻度（间隔不均匀的记录不会被拉平），可切 30 天 / 90 天 / 全部
- 目标体重以橙色参考线画在图上，带直读标签
- 个人基础信息：身高、当前体重、目标体重；当前体重由最新一条记录推算，不单独存，避免和记录对不上
- BMI 及分级（中国成人标准：< 18.5 偏瘦 / < 24 正常 / < 28 超重 / ≥ 28 肥胖）
- 统计：距目标、近 7 天、近 30 天变化、记录区间
- 历史记录可修改、可删除

## 技术结构

单个 Cloudflare Worker 同时提供前端静态资源和 API：

```
src/          React 前端（Vite + TypeScript）
  Chart.tsx   手写 SVG 折线图，含十字准星 tooltip 和键盘导航
  stats.ts    BMI、变化量、区间过滤等纯计算
  api.ts      fetch 封装，写操作统一返回全量状态
worker/       Worker API（/api/*）
schema.sql    D1 表结构
```

`wrangler.jsonc` 里 `run_worker_first: ["/api/*"]` 让 API 路径先进 Worker，其余走静态资源，
`not_found_handling: "single-page-application"` 负责前端路由回退。

### 安全模型：没有

**接口完全公开。** 任何知道这个 URL 的人都能读、改、删所有体重记录，不需要任何凭据。
唯一的"保护"是网址够冷门。这是刻意选的，不是漏掉了。

想加回一层保护，两条路：

- **共享口令**（曾经的做法）：Worker 里读 `env.APP_PASSCODE`，比对请求头 `x-app-passcode`，
  前端存 localStorage。用 `npx wrangler secret put APP_PASSCODE` 设值。改动量约 40 行。
- **Cloudflare Access**（更省事也更强）：在 Zero Trust 里给这个 Worker 加一条策略，
  限定你自己的邮箱，登录走邮箱验证码，应用代码一行不用改。

## 开发

```bash
npm install
npm run dev          # localhost:5173，Worker 跑在本地 workerd + 本地 D1
npm run build
npx wrangler deploy  # 或 npm run deploy
```

首次或改了 schema 后要分别灌到两个库——本地和线上是两个独立的 D1：

```bash
npm run db:local
npm run db:remote
```

改过 `wrangler.jsonc` 之后记得 `npx wrangler types` 重新生成 `worker-configuration.d.ts`。

## 已知取舍

- 同一天称多次时，折线图每天只画一个点，取当天**最后一次**的读数（tooltip 会标注「当天 N 次，取最新」）。
  所有记录本身一条不少，都在历史列表里，也都参与「较上次」的增减计算。
- 目标体重会被算进纵轴范围。目标离当前体重很远时，折线会被压扁——这是如实反映，不是 bug。
- 项目放在 iCloud Drive 里，`node_modules` 会跟着同步、拖慢速度。嫌卡就把整个目录挪到本地磁盘，功能不受影响。
