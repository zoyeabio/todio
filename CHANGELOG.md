# 更新日志

所有重要变更都会记录在此文件中。

## [3.0.0] - 2026-03-25

### 安全加固
- ✅ 完整的用户认证系统（注册/登录/Session）
- ✅ CORS 白名单机制
- ✅ 3个安全响应头（X-Content-Type-Options, X-Frame-Options, X-XSS-Protection）
- ✅ 完整的 XSS 防护
- ✅ 输入验证（邮箱、密码、任务名称）
- ✅ 生产环境错误堆栈隐藏

### 架构升级
- ✅ 从 Node.js 服务器迁移到 Cloudflare Workers
- ✅ 从 localStorage 迁移到 D1 数据库
- ✅ 完全云端同步，支持多设备

### 新增功能
- ✅ 用户注册/登录系统
- ✅ /health 端点（无需认证）
- ✅ 自动化测试脚本（smoke-test.sh）

### 工程改进
- ✅ 完整的安全审计
- ✅ 测试基线文档
- ✅ 自动化构建脚本

### 破坏性变更
- ⚠️ 需要 Cloudflare Workers + D1
- ⚠️ 需要网络连接（无离线模式）
- ⚠️ 数据迁移需要手动导出/导入

### 文件变更
- 删除: server.js, worker/index_assets.mjs, login.html
- 新增: worker/src/api/auth.js, worker/src/utils/crypto.js
- 新增: smoke-test.sh, build.js

## [2.3.0] - 历史版本

### 功能
- ✅ 日历视图任务管理
- ✅ 任务 CRUD 操作
- ✅ 自动延续未完成任务
- ✅ 任务类型分类（实验/国贸/学习/其他）
- ✅ 进度追踪
- ✅ 数据导出功能

### 技术栈
- Node.js 服务器
- localStorage 存储
- 纯前端 JavaScript

---

## 版本对比摘要

### v2.3.0 → v3.0.0

| 项目 | v2.3.0 | v3.0.0 |
|------|--------|--------|
| 安全性 | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| 存储 | localStorage | D1 数据库 |
| 认证 | 无 | 完整系统 |
| 同步 | 单设备 | 多设备 |
| 部署 | Node.js | Workers |

### 升级指南

从 v2.3.0 升级到 v3.0.0：

1. 导出旧数据：`JSON.parse(localStorage.getItem('todio_tasks'))`
2. 注册新账号
3. 使用 API 导入数据
4. 验证功能

---

**当前版本**: v3.0.0
**部署状态**: 生产就绪 ✅
