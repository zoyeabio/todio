# Phase 0: 初始化配置指南

## 项目目标

将 Todio 从 LocalStorage 迁移到 Cloudflare Workers + D1，实现跨设备数据同步。

**核心原则：安全稳定、轻量优雅**

---

## 快速开始

### 1. 安装 Wrangler CLI

```bash
npm install -g wrangler
wrangler --version
```

### 2. 登录 Cloudflare

```bash
wrangler login
```

### 3. 创建 D1 数据库

```bash
wrangler d1 create todio-db
```

**重要：保存输出中的 database_id**

更新 `wrangler.toml`：
```toml
database_id = "你的-database-id"
```

### 4. 初始化数据库结构

```bash
npm run d1:schema
```

验证表创建：
```bash
npm run d1:tables
```

预期输出：
```
users, sessions, tasks
```

### 5. 本地测试

```bash
npm run dev
```

访问 http://localhost:8787/health

### 6. 导出数据备份

打开 index.html，点击「📥 导出数据」按钮，保存备份文件。

---

## 数据库设计

### 表结构

**tasks（任务表）**：
- 采用单表去重化设计，避免复杂 JOIN
- 双 ID 系统：`id`（D1 内部）+ `task_id`（原始时间戳）
- 索引优化：按日期、类型、父任务查询

**设计权衡**：
- ✅ 简单查询，性能优先
- ✅ 保持与现有数据兼容
- ✅ 轻量化，无冗余表

---

## API 接口

已实现的轻量级接口：

```
GET  /health              # 健康检查
POST /api/tasks/batch     # 批量同步（Phase 1 双写）
GET  /api/tasks           # 获取用户任务（Phase 2 双读）
PUT  /api/tasks/:id       # 更新任务
DEL  /api/tasks/:id       # 删除任务
```

**特点**：
- RESTful 设计
- CORS 已配置
- 错误处理完善

---

## 安全措施

### 数据备份
- ✅ 导出功能已集成
- ✅ LocalStorage 始终可用
- ✅ 可随时回退

### 回滚策略
```javascript
// Phase 1 将添加
const USE_API = false;  // 禁用 API，继续使用 LocalStorage
```

---

## 文件结构

```
todio/
├── index.html              # 主应用（已添加导出按钮）
├── wrangler.toml          # Workers 配置
├── package.json           # NPM 脚本
├── worker/
│   ├── index.js           # 入口文件
│   └── src/
│       ├── api/tasks.js  # 任务 API
│       └── db/schema.sql # 数据库结构
└── .gitignore
```

---

## 故障排除

| 问题 | 解决方案 |
|------|----------|
| database_id 未找到 | 检查 wrangler.toml 是否更新 |
| 本地服务无响应 | 确认端口 8787 未被占用 |
| 导出按钮无效 | 刷新页面，检查控制台错误 |

---

## 安全检查清单

Phase 0 完成标准：

- [ ] Cloudflare 账号已登录
- [ ] D1 数据库已创建
- [ ] 数据库表已初始化
- [ ] 本地 Worker 测试通过
- [ ] 数据已导出备份
- [ ] 备份文件安全保存

---

**Phase 0 完成！** 🎉

基础架构已就绪，可进入 Phase 1 双写模式。
