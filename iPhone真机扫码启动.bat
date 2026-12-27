@echo off
chcp 65001 >nul
mode con cols=120 lines=48
title Smart Reminder - iPhone 真机扫码运行 (Expo Go)
cd /d "%~dp0"
if not exist "node_modules\.bin\expo.cmd" (
    echo 请先安装 Node.js 24，在这个文件夹打开终端并执行 npm ci
    echo 安装完成后再双击此文件。
    pause
    exit /b 1
)
echo ============================================================================
echo   【重要】为什么 iPhone 相机扫码会提示「无可用数据」？
echo   1. 必须先在 iPhone App Store 安装支持 SDK 58 的「Expo Go」
echo      (未安装时，苹果相机不认识 exp:// 开头地址，会直接提示无可用数据)
echo   2. 安装好后，用 iPhone 相机扫描下方二维码，或打开 Expo Go 点击
echo      「Enter URL manually」手动输入下面显示的 exp://... 地址
echo   3. 确认两台设备在同一局域网，检查本地网络权限和 Wi-Fi 隔离
echo ============================================================================
echo.
call npm start -- --go
pause
