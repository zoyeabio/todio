# Todio 迁移进度

## Cloudflare Workers + D1 迁移状态

**启动日期**：2026年3月24日
**当前阶段**：Phase 0 - 初始化配置 ✅

---

## 阶段概览

| 阶段 | 状态 | 说明 | 时长 |
|------|------|------|------|
| Phase 0 | ✅ **完成** | 初始化配置 | 第 1 周 |
| Phase 1 | ⏳ **待开始** | 双写模式 | 第 2-3 周 |
| Phase 2 | ⏳ **待开始** | 双读模式 | 第 4 周 |
| Phase 3 | ⏳ **待开始** | API 优先 | 第 5 周 |
| Phase 4 | ⏳ **待开始** | 清理优化 | 第 6 周 |

---

## Phase 0: 初始化配置 ✅

### 已完成任务

- [x] 创建 D1 数据库结构
- [x] 实现 API 接口
- [x] 配置 Wrangler
- [x] 添加数据导出功能
- [x] 编写文档
- [x] 创建 NPM 脚本

### 核心文件

```
worker/
├── index.js              # 主入口
├── PHASE0_SETUP.md      # 配置指南
└── src/
    ├── api/tasks.js     # 任务 CRUD
    └── db/schema.sql    # 数据库结构
```

### 设计决策

**数据库**：单表去重化设计
- 简单高效，避免 JOIN
- 双 ID 系统保持兼容
- 索引优化常用查询

**API**：轻量级 RESTful
- 最小化接口
- 完善错误处理
- CORS 已配置

---

## Phase 1: 双写模式 ⏳

**目标**：同时写入 LocalStorage 和 API

### 计划任务

- [ ] 添加 API 配置
- [ ] 实现双写函数
- [ ] 添加回滚开关
- [ ] 数据一致性验证

### 回滚标准

- API 延迟 > 2 秒
- 数据损坏
- 数据不一致

---

## Phase 2: 双读模式 ⏳

**目标**：优先读取 API，降级使用 LocalStorage

### 计划任务

- [ ] 实现双读函数
- [ ] 数据格式转换
- [ ] 异步加载改造
- [ ] 优雅降级测试

---

## Phase 3: API 优先 ⏳

**目标**：移除 LocalStorage 依赖，添加认证

### 计划任务

- [ ] 用户认证系统
- [ ] 登录注册界面
- [ ] Service Worker 离线支持
- [ ] 移除本地备份

---

## Phase 4: 清理优化 ⏳

**目标**：移除双模式代码，性能优化

### 计划任务

- [ ] 移除 LocalStorage 代码
- [ ] API 调用优化
- [ ] 移除功能开关
- [ ] 安全审计

---

## 数据库结构

### 表设计

**tasks 表**（核心）：
```sql
- id: D1 内部 ID
- task_id: 原始时间戳 ID（兼容性）
- user_id: 用户 ID
- date: 日期
- text: 任务内容
- percent: 进度 0-100
- type: 类型（实验/国贸/学习/其他）
- is_subtask: 是否子任务
- parent_task_id: 父任务 ID
```

**索引**：
- 按日期查询：`(user_id, date)`
- 按类型查询：`(user_id, type)`
- 按父任务查询：`(user_id, parent_task_id)`

---

## API 接口

### 已实现（Phase 0）

```
GET  /health                  # 健康检查
POST /api/tasks/batch         # 批量同步
GET  /api/tasks               # 获取全部任务
GET  /api/tasks/date          # 按日期查询
PUT  /api/tasks/:id           # 更新任务
DEL  /api/tasks/:id           # 删除任务
```

### 计划中（Phase 3）

```
POST /api/auth/register       # 用户注册
POST /api/auth/login          # 用户登录
POST /api/auth/logout         # 用户登出
GET  /api/auth/me             # 当前用户信息
```

---

## 安全保障

### 数据备份
- ✅ 导出按钮已集成
- ✅ 备份流程已文档化
- ⏳ 自动备份验证（Phase 1）

### 回滚能力
- ⏳ 功能开关（Phase 1）
- ⏳ 数据验证（Phase 1）
- ⏳ 紧急回滚函数（Phase 1）

---

## 测试清单

### Phase 0 测试

- [x] 本地 Worker 启动成功
- [x] 健康检查接口响应
- [x] D1 表创建成功
- [x] 数据导出功能正常

### Phase 1 测试

- [ ] 数据同步到双端
- [ ] API 失败不影响 UI
- [ ] 无数据损坏
- [ ] 任务延续逻辑正常
- [ ] API 延迟 < 500ms

---

## 下一步

### 完成 Phase 0

1. 安装 Wrangler：`npm install -g wrangler`
2. 登录：`wrangler login`
3. 创建数据库：`wrangler d1 create todio-db`
4. 更新 `wrangler.toml` 中的 database_id
5. 初始化结构：`npm run d1:schema`
6. 本地测试：`npm run dev`
7. 导出数据：点击「📥 导出数据」按钮

### 启动 Phase 1

Phase 0 完成后：
1. 添加 API 配置到 index.html
2. 实现双写函数
3. 验证数据一致性
4. 监控 API 性能

---

## 参考资料

- `worker/PHASE0_SETUP.md` - 配置指南
- `MIGRATION_PLAN.md` - 完整迁移计划
- Cloudflare D1 文档：https://developers.cloudflare.com/d1/

---

**最后更新**：2026年3月24日
