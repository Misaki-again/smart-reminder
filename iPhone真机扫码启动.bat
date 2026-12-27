@echo off
chcp 65001 >nul
mode con cols=120 lines=48
title Smart Reminder - iPhone 真机扫码运行 (Expo Go)
cd /d "%~dp0"
echo ============================================================================
echo   【重要】为什么 iPhone 相机扫码会提示「无可用数据」？
echo   1. 必须先在 iPhone App Store 搜索并安装免费官方应用「Expo Go」
echo      (未安装时，苹果相机不认识 exp:// 开头地址，会直接提示无可用数据)
echo   2. 安装好后，用 iPhone 相机扫描下方二维码，或打开 Expo Go 点击
echo      「Enter URL manually」手动输入下面显示的 exp://... 地址
echo   3. 请确保 iPhone 和电脑连接同一个 Wi-Fi，并关闭电脑代理/VPN
echo ============================================================================
echo.
call npx expo start --go --clear
pause
