@echo off
rem 密钥签发工作台 · 一键启动（双击运行：自动起服务 + 自动开浏览器）
cd /d D:\edu-workbench
start "密钥签发工作台" cmd /k "node tools/license-web/server.mjs"
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8350/
