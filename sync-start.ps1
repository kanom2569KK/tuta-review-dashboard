# sync-start.ps1 — รันก่อนเริ่มทำงานทุกครั้ง (ดึงโค้ดล่าสุดจาก GitHub ลงเครื่องนี้)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git -and (Test-Path "C:\Program Files\Git\cmd\git.exe")) { $git = "C:\Program Files\Git\cmd\git.exe" }
if (-not $git) { Write-Host "ไม่พบ Git กรุณาติดตั้ง Git for Windows ก่อนครับ" -ForegroundColor Red; exit 1 }

Write-Host "=== กำลังดึงงานล่าสุดจาก GitHub (git pull --rebase) ===" -ForegroundColor Cyan
& $git pull --rebase origin main
Write-Host ""
Write-Host "=== สถานะโฟลเดอร์ปัจจุบัน ===" -ForegroundColor Green
& $git status -s
Write-Host "พร้อมทำงานต่อแล้วครับ!" -ForegroundColor Green
