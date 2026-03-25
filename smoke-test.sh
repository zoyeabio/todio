#!/bin/bash

# ============================================
# Todio Smoke Test - 快速功能验证
# ============================================
# 用途: 每次代码修改后验证核心功能
# 执行: ./smoke-test.sh
# ============================================

set -e  # 遇到错误立即退出

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 配置
API_BASE="http://localhost:8787"
TEST_EMAIL="smoke_$(date +%s)@test.com"
TEST_PASSWORD="test123456"

# 计数器
TOTAL=0
PASSED=0
FAILED=0

# 测试结果函数
pass() {
    echo -e "${GREEN}✅ PASS${NC}: $1"
    ((PASSED++))
    ((TOTAL++))
}

fail() {
    echo -e "${RED}❌ FAIL${NC}: $1"
    ((FAILED++))
    ((TOTAL++))
}

info() {
    echo -e "${YELLOW}ℹ️  INFO${NC}: $1"
}

# 等待服务器启动
wait_for_server() {
    info "等待服务器启动..."
    for i in {1..30}; do
        if curl -s "$API_BASE/health" > /dev/null 2>&1; then
            pass "服务器已启动"
            return
        fi
        sleep 1
    done
    fail "服务器启动超时"
    exit 1
}

# 测试 1: 检查服务器健康状态
test_health() {
    info "测试 1: 健康检查"

    RESPONSE=$(curl -s "$API_BASE/health")
    STATUS=$(echo "$RESPONSE" | jq -r '.status')

    if [ "$STATUS" = "ok" ]; then
        pass "健康检查通过"
    else
        fail "健康检查失败: $RESPONSE"
    fi
}

# 测试 2: 用户注册
test_register() {
    info "测试 2: 用户注册"

    RESPONSE=$(curl -s -X POST "$API_BASE/api/auth/register" \
        -H "Content-Type: application/json" \
        -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")

    SUCCESS=$(echo "$RESPONSE" | jq -r '.success')
    USER_ID=$(echo "$RESPONSE" | jq -r '.userId')

    if [ "$SUCCESS" = "true" ] && [ "$USER_ID" != "null" ]; then
        pass "用户注册成功 (ID: $USER_ID)"
        echo "$USER_ID" > /tmp/smoke_test_user_id
    else
        fail "用户注册失败: $RESPONSE"
    fi
}

# 测试 3: 用户登录
test_login() {
    info "测试 3: 用户登录"

    RESPONSE=$(curl -s -X POST "$API_BASE/api/auth/login" \
        -H "Content-Type: application/json" \
        -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")

    SUCCESS=$(echo "$RESPONSE" | jq -r '.success')
    TOKEN=$(echo "$RESPONSE" | jq -r '.token')

    if [ "$SUCCESS" = "true" ] && [ "$TOKEN" != "null" ]; then
        pass "用户登录成功"
        echo "$TOKEN" > /tmp/smoke_test_token
    else
        fail "用户登录失败: $RESPONSE"
    fi
}

# 测试 4: Token 验证
test_verify_token() {
    info "测试 4: Token 验证"

    TOKEN=$(cat /tmp/smoke_test_token)

    RESPONSE=$(curl -s "$API_BASE/api/auth/verify?token=$TOKEN")
    SUCCESS=$(echo "$RESPONSE" | jq -r '.success')

    if [ "$SUCCESS" = "true" ]; then
        pass "Token 验证成功"
    else
        fail "Token 验证失败: $RESPONSE"
    fi
}

# 测试 5: 创建任务
test_create_tasks() {
    info "测试 5: 批量创建任务"

    TOKEN=$(cat /tmp/smoke_test_token)
    USER_ID=$(cat /tmp/smoke_test_user_id)

    RESPONSE=$(curl -s -X POST "$API_BASE/api/tasks/batch" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $TOKEN" \
        -d "{
            \"userId\": $USER_ID,
            \"tasks\": [
                {\"taskId\": 9991, \"date\": \"2026-03-25\", \"text\": \"Smoke Test Task 1\", \"percent\": 50, \"type\": \"experiment\", \"isSubtask\": 0},
                {\"taskId\": 9992, \"date\": \"2026-03-25\", \"text\": \"Smoke Test Task 2\", \"percent\": 80, \"type\": \"study\", \"isSubtask\": 0}
            ]
        }")

    CREATED=$(echo "$RESPONSE" | jq -r '.created')

    if [ "$CREATED" = "2" ]; then
        pass "批量创建任务成功 (2 个)"
    else
        fail "批量创建任务失败: $RESPONSE"
    fi
}

# 测试 6: 获取任务
test_get_tasks() {
    info "测试 6: 获取任务列表"

    TOKEN=$(cat /tmp/smoke_test_token)
    USER_ID=$(cat /tmp/smoke_test_user_id)

    RESPONSE=$(curl -s "$API_BASE/api/tasks?userId=$USER_ID" \
        -H "Authorization: Bearer $TOKEN")

    TASK_COUNT=$(echo "$RESPONSE" | jq 'length')

    if [ "$TASK_COUNT" -ge 2 ]; then
        pass "获取任务成功 ($TASK_COUNT 个任务)"
    else
        fail "获取任务失败或数量不足: $RESPONSE"
    fi
}

# 测试 7: 更新任务
test_update_task() {
    info "测试 7: 更新任务"

    TOKEN=$(cat /tmp/smoke_test_token)

    RESPONSE=$(curl -s -X PUT "$API_BASE/api/tasks/9991" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $TOKEN" \
        -d '{"updates": {"percent": 100}}')

    SUCCESS=$(echo "$RESPONSE" | jq -r '.success')

    if [ "$SUCCESS" = "true" ]; then
        pass "更新任务成功"
    else
        fail "更新任务失败: $RESPONSE"
    fi
}

# 测试 8: 未认证访问
test_unauthorized_access() {
    info "测试 8: 未认证访问测试"

    RESPONSE=$(curl -s "$API_BASE/api/tasks?userId=1")
    ERROR=$(echo "$RESPONSE" | jq -r '.error')

    if [ "$ERROR" = "Unauthorized" ]; then
        pass "未认证访问正确拒绝"
    else
        fail "未认证访问检查失败: $RESPONSE"
    fi
}

# 测试 9: XSS 防护
test_xss_protection() {
    info "测试 9: XSS 防护测试"

    TOKEN=$(cat /tmp/smoke_test_token)
    USER_ID=$(cat /tmp/smoke_test_user_id)

    # 尝试创建包含 XSS 的任务
    RESPONSE=$(curl -s -X POST "$API_BASE/api/tasks/batch" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $TOKEN" \
        -d "{
            \"userId\": $USER_ID,
            \"tasks\": [
                {\"taskId\": 9993, \"date\": \"2026-03-25\", \"text\": \"<script>alert('XSS')</script>\", \"percent\": 0, \"type\": \"other\", \"isSubtask\": 0}
            ]
        }")

    CREATED=$(echo "$RESPONSE" | jq -r '.created')

    if [ "$CREATED" = "1" ]; then
        # 获取任务并验证是否被转义
        TASKS=$(curl -s "$API_BASE/api/tasks?userId=$USER_ID" \
            -H "Authorization: Bearer $TOKEN")

        if echo "$TASKS" | grep -q "&lt;script&gt;"; then
            pass "XSS 防护生效（脚本已转义）"
        else
            fail "XSS 防护可能失效"
        fi
    else
        fail "XSS 测试任务创建失败"
    fi
}

# 测试 10: 用户登出
test_logout() {
    info "测试 10: 用户登出"

    TOKEN=$(cat /tmp/smoke_test_token)

    RESPONSE=$(curl -s -X POST "$API_BASE/api/auth/logout" \
        -H "Authorization: Bearer $TOKEN")

    SUCCESS=$(echo "$RESPONSE" | jq -r '.success')

    if [ "$SUCCESS" = "true" ]; then
        pass "用户登出成功"
    else
        fail "用户登出失败: $RESPONSE"
    fi
}

# 清理临时文件
cleanup() {
    rm -f /tmp/smoke_test_token /tmp/smoke_test_user_id
}

# 主测试流程
main() {
    echo ""
    echo "=========================================="
    echo "🧪 Todio Smoke Test"
    echo "=========================================="
    echo ""

    # 检查依赖
    if ! command -v jq &> /dev/null; then
        echo "错误: 需要安装 jq"
        echo "安装: brew install jq"
        exit 1
    fi

    # 检查服务器
    wait_for_server

    # 执行测试
    test_health
    test_register
    test_login
    test_verify_token
    test_create_tasks
    test_get_tasks
    test_update_task
    test_unauthorized_access
    test_xss_protection
    test_logout

    # 清理
    cleanup

    # 输出结果
    echo ""
    echo "=========================================="
    echo "📊 测试结果"
    echo "=========================================="
    echo -e "总计: $TOTAL"
    echo -e "${GREEN}通过: $PASSED${NC}"
    echo -e "${RED}失败: $FAILED${NC}"
    echo ""

    if [ $FAILED -eq 0 ]; then
        echo -e "${GREEN}🎉 所有测试通过！${NC}"
        exit 0
    else
        echo -e "${RED}⚠️  存在失败的测试${NC}"
        exit 1
    fi
}

# 捕获 Ctrl+C
trap cleanup EXIT

# 运行测试
main
