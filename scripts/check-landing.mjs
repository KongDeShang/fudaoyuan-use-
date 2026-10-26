#!/usr/bin/env node
/**
 * landing 页一致性检查（O-6）。
 *
 * 检查：
 * 1. landing/index.html 存在；
 * 2. <title> / <meta name="description"> / 页脚版权都带着 package.json 的当前版本号；
 * 3. 所有「下载」链接都指向由 product-editions.json 推导出的统一包 Release 页
 *    （同一 URL 手抄多份，最容易在改链接时只改了一半）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0

function fail(message) {
  console.error('[check-landing] ' + message)
  failed++
}

function read(rel) {
  return readFileSync(join(root, rel), 'utf8')
}

const landingPath = join(root, 'landing', 'index.html')
if (!existsSync(landingPath)) {
  fail('缺少文件：landing/index.html')
  process.exit(1)
}

const pkg = JSON.parse(read('package.json'))
const version = String(pkg.version)
const tag = `v${version}`

const editions = JSON.parse(read('src/shared/product-editions.json'))
const releaseRepo = editions && editions.counselor && editions.counselor.releaseRepo
if (!releaseRepo || !String(releaseRepo).includes('/')) {
  fail('product-editions.json 缺少 counselor.releaseRepo')
  process.exit(1)
}
const releaseRepoPath = String(releaseRepo).replace(/^https?:\/\/github\.com\//, '')
const unifiedDownloadUrl = `https://github.com/${releaseRepoPath}/releases/latest/download/edu-workbench-unified-setup.exe`

const html = read('landing/index.html')

// 1. 标题与描述带当前版本
const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i)
const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)
if (!titleMatch || !titleMatch[1].includes(tag)) {
  fail(`<title> 缺当前版本号 ${tag}`)
}
if (!descMatch || !descMatch[1].includes(tag)) {
  fail(`<meta name="description"> 缺当前版本号 ${tag}`)
}

// 2. 页脚版权带版本（首屏可见的「版本声明」）
const hasFooterVersion = /Copyright\s*©\s*2026[\s\S]{0,80}v\d+\.\d+\.\d+/.test(html)
if (!hasFooterVersion) {
  fail('页脚版权行缺版本号')
}

// 3. 所有外链下载按钮都指向统一包直链（首次安装选角色）
const downloadLinks = [...html.matchAll(/href="(https:\/\/github\.com\/[^"]*releases\/latest[^"]*)"[^>]*aria-label="[^"]*下载[^"]*"/gi)]
  .map(m => m[1])
const badLinks = downloadLinks.filter(href => href !== unifiedDownloadUrl)
if (!downloadLinks.length) {
  fail('没有找到任何带「下载」aria-label 的 Release 链接')
} else if (badLinks.length) {
  fail(`下载链接与统一包直链不一致（期望 ${unifiedDownloadUrl}）：${badLinks.join(', ')}`)
}

if (failed) {
  console.error(`[check-landing] ${failed} 项未通过`)
  process.exit(1)
}
console.log(`[check-landing] OK（${tag} / ${unifiedDownloadUrl} / ${downloadLinks.length} 个下载入口）`)
