# Todio Cloud

> **简洁优雅的任务管理工具 - 多端同步 · 实时备份 · 安全可靠**

[![Version](https://img.shields.io/badge/version-3.0.0-blue.svg)]()
[![Security](https://img.shields.io/badge/security-5%2F5-green.svg)]()

## ✨ 特性

- 📅 日历视图 + 任务管理
- 🔄 未完成任务自动延续
- 🏷️ 分类标签（实验/国贸/学习/其他）
- 📊 进度追踪（0-100%）
- 🔐 Cloudflare Workers + D1 云端同步
- 🛡️ 完整认证 + 安全防护

## 🚀 快速开始

### 本地开发
```bash
npm install
npm run dev
open http://localhost:8787
```

### 生产部署
```bash
node build.js
wrangler d1 execute todio-db --file=worker/src/db/schema.sql
npm run deploy
```

## 📱 使用

- **登录**: 邮箱 + 密码注册/登录
- **添加任务**: 名称 + 进度 + 类型
- **筛选**: View All Tasks
- **导出**: Export Data

## 🔧 技术栈

- 前端: 纯 HTML/CSS/JS
- 后端: Cloudflare Workers
- 数据库: Cloudflare D1
- 认证: Session + SHA-256

## 🛡️ 安全

- ✅ Session 认证（30天）
- ✅ 密码哈希
- ✅ CORS 白名单
- ✅ XSS 防护
- ✅ 输入验证

## 📊 版本

### v3.0.0
- 完整认证系统
- 云端同步
- 安全加固

### v2.3.0
- 基础版本

详见 [CHANGELOG.md](CHANGELOG.md)

## 🧪 测试

```bash
./smoke-test.sh
```

## 📄 许可证

MIT

---

**Todio Cloud** - 简洁优雅的任务管理
