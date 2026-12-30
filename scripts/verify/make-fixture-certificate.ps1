# Generates the local HTTPS fixture certificate used by verify:managed.
# The certificate is not left trusted: e2e-managed.mjs adds it to the current
# user's Root store for the run and removes it again afterwards.
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$certDir = Join-Path $repoRoot '.sandbox\certs'
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

$cert = New-SelfSignedCertificate `
  -Subject 'CN=127.0.0.1' `
  -TextExtension @('2.5.29.17={text}IPAddress=127.0.0.1&DNS=localhost') `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -KeyExportPolicy Exportable `
  -Type SSLServerAuthentication `
  -NotAfter (Get-Date).AddMonths(24) `
  -FriendlyName 'DSH BrowserWorkbench verify fixture'

try {
  $certPath = Join-Path $certDir 'fixture.cer'
  $pfxPath = Join-Path $certDir 'fixture.pfx'
  Export-Certificate -Cert $cert -FilePath $certPath | Out-Null
  # Node's https server loads this PFX without a passphrase.
  $plain = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($cert)
  $bytes = $plain.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, '')
  [System.IO.File]::WriteAllBytes($pfxPath, $bytes)
  Write-Output "fixture certificate written: $certPath"
  Write-Output "fixture PFX written:        $pfxPath"
} finally {
  Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
}
