# 生成 Windows 自签代码签名测试证书（P1-1 过渡方案）
# 用途：开发期给安装包/主程序加 Authenticode 签名，验证签名链路与构建流程。
# 正式发布需替换为 OV/EV 证书；自签证书在干净机器上仍会提示“未知发布者”。
#
# 用法：
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-test-cert.ps1
# 可选环境变量：
#   EW_TEST_CERT_PASSWORD   PFX 口令（默认 "ew-test-cert"）
# 产物：
#   scripts/signing/test-code-sign.pfx    （已加入 .gitignore，绝不入库）

$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot 'signing'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$pfx = Join-Path $dir 'test-code-sign.pfx'
$password = if ($env:EW_TEST_CERT_PASSWORD) { $env:EW_TEST_CERT_PASSWORD } else { 'ew-test-cert' }
$secure = ConvertTo-SecureString -String $password -Force -AsPlainText

$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject 'CN=Edu-Workbench Test, O=Edu-Workbench Dev, C=CN' `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -KeyExportPolicy Exportable `
  -NotAfter (Get-Date).AddYears(3)

Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $secure | Out-Null
Write-Host "已生成测试证书：$pfx"
Write-Host "指纹：$($cert.Thumbprint)"
