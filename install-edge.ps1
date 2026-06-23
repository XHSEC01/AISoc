# SOC 日志研判AI助手 - Edge 安装助手
$extPath = Split-Path -Parent $MyInvocation.MyCommand.Path
$extPath = (Resolve-Path $extPath).Path

Write-Host ""
Write-Host "SOC 日志研判AI助手 - Microsoft Edge 安装" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "扩展目录：" -ForegroundColor Yellow
Write-Host $extPath
Write-Host ""
Write-Host "安装步骤：" -ForegroundColor Green
Write-Host "  1. Edge 将自动打开扩展管理页"
Write-Host "  2. 开启左下角 [开发人员模式]"
Write-Host "  3. 点击 [加载解压缩的扩展]"
Write-Host "  4. 选择上面显示的扩展目录"
Write-Host ""

Set-Clipboard -Value $extPath
Write-Host "扩展路径已复制到剪贴板。" -ForegroundColor Green
Write-Host ""

Start-Process "msedge://extensions"
