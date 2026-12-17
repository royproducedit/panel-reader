$ErrorActionPreference = 'Stop'
$base = 'https://royproducedit.github.io/panel-reader/'
$data = Join-Path $env:LOCALAPPDATA 'Tachidesk'
if (-not (Test-Path $data)) {
  Write-Host 'Open Suwayomi once so it creates its folder, close it, then run this again.' -ForegroundColor Yellow
  return
}
$ui = Join-Path $data 'webUI'
New-Item -ItemType Directory -Force -Path $ui | Out-Null
$files = @('index.html','app.css','boot.js','m1.js','m2.js','m3.js','m4.js','m5.js','m6.js','m7.js','sw.js','manifest.webmanifest','icon.svg')
foreach ($f in $files) {
  Invoke-WebRequest -UseBasicParsing -Uri ($base + $f + '?t=' + (Get-Date).Ticks) -OutFile (Join-Path $ui $f)
  Write-Host ('Downloaded ' + $f)
}
$conf = Join-Path $data 'server.conf'
if (Test-Path $conf) {
  $text = Get-Content -Raw $conf
  if ($text -match 'server\.webUIFlavor') {
    $text = $text -replace 'server\.webUIFlavor\s*=\s*"[^"]*"', 'server.webUIFlavor = "Custom"'
  } else {
    $text = $text + "`r`nserver.webUIFlavor = `"Custom`"`r`n"
  }
  Set-Content -Path $conf -Value $text -NoNewline
  Write-Host 'Switched Suwayomi to the Panel Reader screen.'
} else {
  Write-Host 'server.conf not found. Start Suwayomi once, close it, and run this again.' -ForegroundColor Yellow
  return
}
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' -or $_.IPAddress -like '172.*' } | Select-Object -First 1).IPAddress
Write-Host ''
Write-Host 'Done. Start Suwayomi again, then open this on your iPhone (same Wi-Fi):' -ForegroundColor Green
Write-Host ('http://' + $ip + ':4567') -ForegroundColor Green
