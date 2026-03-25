#!/usr/bin/env node

/**
 * Todio Cloud - 构建脚本
 * 
 * 功能：
 * 1. 读取 index.html
 * 2. 生成 worker/build/index.html（用于 Workers 部署）
 * 3. 更新 worker/index.js 的 MAIN_HTML 常量
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

console.log('🔨 Todio Cloud 构建脚本启动...\n');

// 读取 index.html
const sourcePath = join(__dirname, 'index.html');
const htmlContent = readFileSync(sourcePath, 'utf-8');

console.log(`✅ 读取 index.html: ${htmlContent.length} 字符`);

// 转义 HTML 为 JavaScript 字符串
const escapedHtml = htmlContent
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');

// 生成 MAIN_HTML 常量声明
const mainHtmlConst = `const MAIN_HTML = "${escapedHtml}";\n`;

// 读取 worker/index.js
const workerIndexPath = join(__dirname, 'worker', 'index.js');
let workerCode = readFileSync(workerIndexPath, 'utf-8');

// 替换 MAIN_HTML 声明
workerCode = workerCode.replace(
    /const MAIN_HTML = "[\s\S]*?";\n/,
    mainHtmlConst
);

// 写回 worker/index.js
writeFileSync(workerIndexPath, workerCode, 'utf-8');
console.log('✅ 更新 worker/index.js');

// 同时保存到 worker/build/index.html（备用）
const buildDir = join(__dirname, 'worker', 'build');
if (!existsSync(buildDir)) {
    mkdirSync(buildDir, { recursive: true });
}
const buildPath = join(buildDir, 'index.html');
writeFileSync(buildPath, htmlContent, 'utf-8');
console.log('✅ 保存 worker/build/index.html');

console.log('\n✨ 构建完成！');
console.log('   已更新 worker/index.js 的 MAIN_HTML 常量');
console.log('   已保存 worker/build/index.html 备份文件');
