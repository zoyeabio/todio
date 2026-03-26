# Todio Cloud

轻量、工程化的 Cloudflare Workers + D1 任务应用。

## 特性

- 日历视图和任务管理
- 稳定任务 ID + 每日状态存储
- 未完成任务自动延续
- 任务标题跨天同步，进度按天独立
- 删除整个逻辑任务历史，主任务会连带删除子任务
- HttpOnly Session Cookie + PBKDF2 + 轻量限流

## 本地开发

```bash
npm run d1:migrate
npm run dev
```

- 浏览器打开终端里 Wrangler 输出的地址，通常是 `http://localhost:8787`
- 如果默认端口被占用，Wrangler 会自动切到下一个可用端口

## 校验

```bash
npm run lint
npm run test:unit
npm run smoke
npm run deploy:dry-run
```

## 部署

```bash
npm run d1:migrate:prod
npm run deploy
```

- GitHub CI 会跑 `lint`、`test:unit`、`smoke`、`deploy:dry-run`
- GitHub 部署工作流是手动触发
- 需要配置 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`

## 技术栈

- 前端: HTML / CSS / JavaScript
- 后端: Cloudflare Workers
- 数据库: Cloudflare D1
- 认证: Session Cookie + PBKDF2-SHA256

## 文档

- 变更记录见 [CHANGELOG.md](CHANGELOG.md)
