# 更新日志

## 3.0.0 - 2026-03-25

- 迁移到 Cloudflare Workers + D1
- 前端改为 Workers 静态资源
- 认证改为 HttpOnly Session Cookie + PBKDF2-SHA256
- 增加服务端输入校验、基础限流、过期会话清理
- 任务模型改为稳定任务 ID + 每日状态
- 跨天延续复用同一个任务 ID
- 删除改为删除整个逻辑任务历史，并增加确认提示
- 增加 `lint`、`test:unit`、`smoke`、`deploy:dry-run`
- 接入 GitHub CI 和手动生产部署流程

## 2.3.0

- 本地版本
- 基于 localStorage
- 无完整认证
