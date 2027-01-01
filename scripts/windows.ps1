# PowerShell 5.1+. Only the child process gets the new PATH.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Test-AtlasRuntime {
  if (!(Get-Command node.exe -ErrorAction SilentlyContinue) -or !(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { return $false }
  try {
    & node.exe --no-warnings -e "if (+process.versions.node.split('.')[0] < 24 || !require('node:sqlite').DatabaseSync) process.exit(1)" 2>$null
    if ($LASTEXITCODE -ne 0) { return $false }
    & npm.cmd --version *> $null
    return ($LASTEXITCODE -eq 0)
  } catch { return $false }
}
if (!(Test-Path -LiteralPath 'scripts/local.mjs') -or !(Test-Path -LiteralPath 'package-lock.json')) {
  throw 'Please extract the entire Body Atlas ZIP first.'
}
Write-Host '[1/4] Checking Node.js, npm and SQLite...'
if ($env:ATLAS_PORTABLE -eq '1' -or !(Test-AtlasRuntime)) {
  $version = 'v24.24.0'
  $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  switch ($cpu) {
    'AMD64' { $arch = 'x64' }
    'ARM64' { $arch = 'arm64' }
    default { throw 'Install Node.js 24+ with npm for this CPU. See README.md.' }
  }
  $name = "node-$version-win-$arch"
  $archive = "$name.zip"
  $base = Join-Path $env:LOCALAPPDATA 'BodyAtlas'
  $runtime = Join-Path $base $name
  $env:Path = "$runtime;$env:Path"
  if (!(Test-Path -LiteralPath "$runtime\node.exe") -or !(Test-Path -LiteralPath "$runtime\npm.cmd") -or !(Test-AtlasRuntime)) {
    $tmp = Join-Path $base ('.setup-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($tmp)
    try {
      Write-Host "Installing Node.js and npm into $runtime"
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      $ProgressPreference = 'SilentlyContinue'
      $file = Join-Path $tmp $archive
      Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$version/$archive" -OutFile $file
      $rows = @(Get-Content -LiteralPath "$PSScriptRoot\node-sha256.txt" | Where-Object { ($_ -split '\s+')[1] -eq $archive })
      if ($rows.Count -ne 1 -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne ($rows[0] -split '\s+')[0]) {
        throw 'SHA-256 mismatch. Installation stopped.'
      }
      Expand-Archive -LiteralPath $file -DestinationPath $tmp
      if (!(Test-Path -LiteralPath "$tmp\$name\node.exe") -or !(Test-Path -LiteralPath "$tmp\$name\npm.cmd")) { throw 'Incomplete archive.' }
      if (Test-Path -LiteralPath $runtime) { Move-Item -LiteralPath $runtime -Destination ($runtime + '.old-' + [Guid]::NewGuid().ToString('N')) }
      Move-Item -LiteralPath "$tmp\$name" -Destination $runtime
      if (!(Test-AtlasRuntime)) { throw 'Cannot start Node.js. Check system compatibility and README.md.' }
    } finally {
      Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}
& node.exe scripts/local.mjs
exit $LASTEXITCODE
