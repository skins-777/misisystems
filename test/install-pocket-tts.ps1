# Offline Pocket TTS installer regression. Uses a disposable PATH and never installs packages.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$installerSource = Join-Path $repo 'scripts/install-pocket-tts.ps1'
if (-not (Test-Path -LiteralPath $installerSource)) { throw "Missing $installerSource" }

$root = Join-Path ([IO.Path]::GetTempPath()) ("miso-install-pocket-" + [guid]::NewGuid().ToString())
$originalPath = $env:PATH
try {
  $scripts = Join-Path $root 'scripts'
  $bin = Join-Path $root 'bin'
  New-Item -ItemType Directory -Force -Path $scripts, $bin | Out-Null
  Copy-Item -LiteralPath $installerSource -Destination (Join-Path $scripts 'install-pocket-tts.ps1')

  $log = Join-Path $root 'python-args.log'
  if ($IsWindows -or $env:OS -eq 'Windows_NT') {
    $python = Join-Path $bin 'python.cmd'
    @"
@echo off
echo %*>> "$log"
echo %* | findstr /C:"-3" >nul
if %ERRORLEVEL%==0 (
  echo Unknown option: -3 1>&2
  exit /b 1
)
if "%*"=="-m pip install --user pocket-tts" exit /b 0
echo unexpected python args: %* 1>&2
exit /b 1
"@ | Set-Content -LiteralPath $python -NoNewline
  } else {
    $python = Join-Path $bin 'python'
    @"
#!/bin/sh
printf '%s\n' "`$*" >> "$log"
for arg in "`$@"; do
  if [ "`$arg" = "-3" ]; then
    echo 'Unknown option: -3' >&2
    exit 1
  fi
done
if [ "`$*" = "-m pip install --user pocket-tts" ]; then
  exit 0
fi
echo "unexpected python args: `$*" >&2
exit 1
"@ | Set-Content -LiteralPath $python -NoNewline
    chmod +x $python
  }

  $env:PATH = $bin
  if (Get-Command uv -ErrorAction SilentlyContinue) { throw 'Fixture PATH still exposes uv' }
  if (Get-Command py -ErrorAction SilentlyContinue) { throw 'Fixture PATH still exposes py' }
  if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Fixture PATH is missing python' }

  $output = & (Join-Path $scripts 'install-pocket-tts.ps1') *>&1 | Out-String
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Pocket TTS install failed: $output" }
  if (-not (Test-Path -LiteralPath $log)) { throw 'Installer never invoked the fixture python' }
  $recorded = @(Get-Content -LiteralPath $log | Where-Object { $_ })
  if ($recorded.Count -ne 1) { throw "Expected one python invocation, got: $($recorded -join ' | ')" }
  if ($recorded[0] -match '(^|\s)-3(\s|$)') { throw "Installer passed -3 to python: $($recorded[0])" }
  if ($recorded[0] -ne '-m pip install --user pocket-tts') {
    throw "Installer invoked python with unexpected args: $($recorded[0])"
  }
}
finally {
  $env:PATH = $originalPath
  Set-Location -LiteralPath $repo
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}

Write-Host 'install-pocket-tts python fallback regression passed'
