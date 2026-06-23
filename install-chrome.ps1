# SOC 日志研判AI助手 - Chrome 安装助手
$extPath = Split-Path -Parent $MyInvocation.MyCommand.Path
$extPath = (Resolve-Path $extPath).Path

Write-Host ""
Write-Host "SOC 日志研判AI助手 - Google Chrome 安装" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "扩展目录：" -ForegroundColor Yellow
Write-Host $extPath
Write-Host ""
Write-Host "安装步骤：" -ForegroundColor Green
Write-Host "  1. Chrome 将自动打开扩展管理页"
Write-Host "  2. 开启右上角 [开发者模式]"
Write-Host "  3. 点击 [加载已解压的扩展程序]"
Write-Host "  4. 选择上面显示的扩展目录"
Write-Host ""

Set-Clipboard -Value $extPath
Write-Host "扩展路径已复制到剪贴板。" -ForegroundColor Green
Write-Host ""

Start-Process "chrome://extensions"
