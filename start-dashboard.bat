@echo off
chcp 65001 > nul
cd /d "%~dp0"
title AI Agent 全景技能看板
echo 正在启动 AI Agent 引擎与技能全景看板...
start http://localhost:3790
node src/server.js
pause