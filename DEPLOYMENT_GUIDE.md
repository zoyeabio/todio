# Todio Cloudflare Workers + D1 部署指南

## 部署前检查

- ✅ 本地测试通过
- ✅ 数据导出功能正常
- ✅ API 接口完整
- ✅ 环境自动检测已配置

---

## 部署步骤

### 第一步：创建云端 D1 数据库

```bash
# 创建生产数据库
wrangler d1 create todio-db-prod
```

**重要**：保存输出中的 `database_id`

示例输出：
```
✅ Successfully created DB 'todio-db-prod'

[[d1_databases]]
binding = "DB"
database_name = "todio-db-prod"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

---

### 第二步：更新 wrangler.toml

打开 `wrangler.toml`，替换以下内容：

```toml
database_id = "YOUR_D1_DATABASE_ID"  # ⚠️ 替换为实际的 database_id
```

替换为：

```toml
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  # 您的实际 ID
```

---

### 第三步：初始化数据库结构

```bash
# 初始化生产数据库表
wrangler d1 execute todio-db-prod --file=worker/src/db/schema_test.sql
```

验证表创建：

```bash
wrangler d1 execute todio-db-prod --command="SELECT name FROM sqlite_master WHERE type='table';"
```

预期输出：
```
users, sessions, tasks, ...
```

---

### 第四步：部署 Worker

```bash
# 部署到 Cloudflare Workers
wrangler deploy
```

输出示例：
```
✅ Successfully published your Worker to
  https://todio-api.your-subdomain.workers.dev
```

**保存这个域名**，这是您应用的访问地址。

---

### 第五步：访问应用

在浏览器打开部署后的域名：
```
https://todio-api.your-subdomain.workers.dev
```

---

## 数据存储模式

### 当前默认：LocalStorage 模式

```javascript
USE_API: false
```

**特点**：
- ✅ 数据存储在浏览器 LocalStorage
- ✅ 离线可用
- ✅ 隐私安全
- ❌ 无法跨设备同步

### 启用云端同步：D1 + LocalStorage 模式

**修改**：将 `USE_API` 改为 `true`

```javascript
USE_API: true
```

**特点**：
- ✅ 数据存储在 D1 数据库
- ✅ 支持跨设备同步
- ✅ 数据云端备份
- ⚠️ 需要网络连接

---

## 部署后配置

### 选项 A：继续使用 LocalStorage（推荐初期）

**操作**：无需修改

**适用场景**：
- 个人使用
- 单设备访问
- 测试阶段

### 选项 B：启用云端同步（推荐多设备用户）

**操作**：
1. 修改 `index.html` 中的配置：
   ```javascript
   USE_API: true  // 改为 true
   ```

2. 重新部署：
   ```bash
   wrangler deploy
   ```

3. 清除浏览器缓存，刷新页面

**适用场景**：
- 多设备使用
- 需要数据备份
- 需要跨设备同步

---

## 域名配置（可选）

### 使用自定义域名

1. 在 Cloudflare 添加域名
2. 修改 `wrangler.toml`：
   ```toml
   routes = [
     { pattern = "todio.yourdomain.com/*", zone_name = "yourdomain.com" }
   ]
   ```

3. 重新部署：
   ```bash
   wrangler deploy
   ```

---

## 数据迁移

### 从 LocalStorage 迁移到 D1

**方法一：使用导出功能**

1. 在旧设备点击「📥 导出数据」
2. 在新设备导入（需实现导入功能）

**方法二：启用双写模式（Phase 1）**

- 同时写入 LocalStorage 和 D1
- 数据自动同步
- 未来实现

---

## 故障排查

### 问题 1：部署后访问 404

**检查**：
- Worker 是否部署成功
- 域名是否正确
- 路由配置是否正确

### 问题 2：API 调用失败

**检查**：
- D1 数据库是否创建
- database_id 是否正确
- 数据库表是否初始化

### 问题 3：数据不同步

**检查**：
- USE_API 是否为 true
- 网络连接是否正常
- 控制台是否有错误

---

## 成本估算

**Cloudflare Workers 免费额度**：
- 每天 100,000 个请求
- D1 数据库：5GB 存储
- 完全免费，足够个人使用

---

## 安全建议

1. **数据备份**：定期导出数据
2. **访问控制**：未来添加用户认证
3. **HTTPS**：Cloudflare 自动提供
4. **CORS**：当前允许所有来源（可限制）

---

## 总结

**部署后您将获得**：
- ✅ HTTPS 安全访问
- ✅ 全球 CDN 加速
- ✅ 免费无限额度
- ✅ 可选的云端同步
- ✅ 跨设备访问能力

**下一步**：
1. 按照上述步骤部署
2. 测试所有功能
3. 根据需要启用云端同步

---

**需要帮助？**
- 查看本地测试报告：`TEST_REPORT_LOCAL.md`
- 查看 API 文档：`MIGRATION_STATUS.md`
