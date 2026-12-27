@echo off
chcp 65001 >nul
mode con cols=120 lines=36
title Smart Reminder - 电脑与手机浏览器预览
cd /d "%~dp0"
echo ============================================================================
echo   正在启动 Smart Reminder 完整客户端...
echo   - 电脑浏览器请访问：http://localhost:8081
echo   - 若不想装 Expo Go，同 Wi-Fi 下 iPhone Safari 也可直接访问本机局域网IP:8081
echo ============================================================================
echo.
call npx expo start --web --port 8081
pause
