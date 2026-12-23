@echo off
chcp 65001 >nul
set PYTHONUTF8=1
title YouTube Hype Tracker
python "%~dp0downloader\server.py"
if errorlevel 1 pause
