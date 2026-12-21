# sync-save.ps1 — รันหลังเลิกงานทุกครั้ง (บันทึกและส่งโค้ดขึ้น GitHub + อัปเดต GitHub Pages อัตโนมัติ)
param(
  [string]$Message = ""
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git -and (Test-Path "C:\Program Files\Git\cmd\git.exe")) { $git = "C:\Program Files\Git\cmd\git.exe" }
if (-not $git) { Write-Host "ไม่พบ Git กรุณาติดตั้ง Git for Windows ก่อนครับ" -ForegroundColor Red; exit 1 }

$changes = & $git status --porcelain
if (-not $changes) {
  Write-Host "ไม่มีไฟล์ที่แก้ไขเพิ่มเติมครับ — ข้อมูลตรงกับ GitHub แล้ว" -ForegroundColor Yellow
  exit 0
}

if (-not $Message) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm"
  $Message = "Update from $env:COMPUTERNAME ($ts)"
}

Write-Host "=== กำลังบันทึกและส่งงานขึ้น GitHub ===" -ForegroundColor Cyan
& $git add -A
& $git commit -m $Message
& $git pull --rebase origin main
& $git push origin main
Write-Host "ส่งขึ้น GitHub เรียบร้อยแล้ว! (GitHub Pages จะอัปเดตอัตโนมัติภายใน ~1 นาที)" -ForegroundColor Green
