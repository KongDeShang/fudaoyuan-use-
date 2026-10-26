# 用测试证书给 Windows 产物加 Authenticode 签名（P1-1 过渡方案）
# 用法：
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sign-windows.ps1 -Dir release
# 可选：
#   -Password   PFX 口令（默认 ew-test-cert，或环境变量 EW_TEST_CERT_PASSWORD）
#   -Timestamp  时间戳服务器（默认空 = 离线不盖时间戳）
param(
  [string]$Dir = 'release',
  [string]$Password = '',
  [string]$Timestamp = ''
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pfx = Join-Path $PSScriptRoot 'signing\test-code-sign.pfx'

if (-not (Test-Path -LiteralPath $pfx)) {
  Write-Host ("未找到证书文件：" + $pfx)
  Write-Host "请先运行 npm run make:test-cert"
  exit 1
}

if ($Password -ne '') {
  $pass = $Password
} elseif ($env:EW_TEST_CERT_PASSWORD) {
  $pass = $env:EW_TEST_CERT_PASSWORD
} else {
  $pass = 'ew-test-cert'
}

$secure = ConvertTo-SecureString -String $pass -Force -AsPlainText
$cert = Import-PfxCertificate -FilePath $pfx -CertStoreLocation 'Cert:\CurrentUser\My' -Password $secure

$target = Join-Path $root $Dir
if (-not (Test-Path -LiteralPath $target)) {
  Write-Host ("目录不存在：" + $target)
  exit 1
}

$files = Get-ChildItem -Path $target -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Extension -eq '.exe' -or $_.Extension -eq '.dll'
}

if (-not $files) {
  Write-Host "没有找到可签名的文件（.exe/.dll）"
  exit 1
}

foreach ($f in $files) {
  if ($Timestamp -ne '') {
    Set-AuthenticodeSignature -FilePath $f.FullName -Certificate $cert -TimestampServer $Timestamp | Out-Null
  } else {
    Set-AuthenticodeSignature -FilePath $f.FullName -Certificate $cert | Out-Null
  }
  $sig = Get-AuthenticodeSignature -FilePath $f.FullName
  $rel = $f.FullName
  if ($rel.StartsWith($root)) { $rel = $rel.Substring($root.Length + 1) }
  Write-Host ("{0} -> {1}" -f $rel, $sig.Status)
}

Write-Host ("签名完成：共 {0} 个文件" -f @($files).Count)
