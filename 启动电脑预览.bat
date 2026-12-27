@echo off
chcp 65001 >nul
mode con cols=120 lines=36
title Smart Reminder - 电脑与手机浏览器预览
cd /d "%~dp0"
if not exist "node_modules\.bin\expo.cmd" (
    echo 请先安装 Node.js 24，在这个文件夹打开终端并执行 npm ci
    echo 安装完成后再双击此文件。
    pause
    exit /b 1
)
echo ============================================================================
echo   正在启动 Smart Reminder 网页预览，手机定时通知需要安装 App。
echo   - 电脑浏览器请访问：http://localhost:8081
echo   - 若不想装 Expo Go，同 Wi-Fi 下 iPhone Safari 也可直接访问本机局域网IP:8081
echo ============================================================================
echo.
call npm run web -- --port 8081
pause
