# Offline Pocket TTS installer regression. Uses a disposable PATH and never installs packages.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$installerSource = Join-Path $repo 'scripts/install-pocket-tts.ps1'
if (-not (Test-Path -LiteralPath $installerSource)) { throw "Missing $installerSource" }

function Write-PythonStub([string]$Bin, [string]$Log, [int]$ExitCode) {
  if ($IsWindows -or $env:OS -eq 'Windows_NT') {
    $python = Join-Path $Bin 'python.cmd'
    @"
@echo off
echo %*>> "$Log"
if "%*"=="-3 -m pip install --user pocket-tts" (
  echo Unknown option: -3 1>&2
  exit /b 1
)
if "%*"=="-m pip install --user pocket-tts" exit /b $ExitCode
echo unexpected python args: %* 1>&2
exit /b 1
"@ | Set-Content -LiteralPath $python -NoNewline
  } else {
    $python = Join-Path $Bin 'python'
    @"
#!/bin/sh
printf '%s\n' "`$*" >> "$Log"
if [ "`$*" = "-3 -m pip install --user pocket-tts" ]; then
  echo 'Unknown option: -3' >&2
  exit 1
fi
if [ "`$*" = "-m pip install --user pocket-tts" ]; then
  exit $ExitCode
fi
echo "unexpected python args: `$*" >&2
exit 1
"@ | Set-Content -LiteralPath $python -NoNewline
    chmod +x $python
  }
}

function Invoke-InstallerCase([string]$Name, [int]$StubExit) {
  $root = Join-Path ([IO.Path]::GetTempPath()) ("miso-install-pocket-" + [guid]::NewGuid().ToString())
  $originalPath = $env:PATH
  try {
    $scripts = Join-Path $root 'scripts'
    $bin = Join-Path $root 'bin'
    New-Item -ItemType Directory -Force -Path $scripts, $bin | Out-Null
    Copy-Item -LiteralPath $installerSource -Destination (Join-Path $scripts 'install-pocket-tts.ps1')

    $log = Join-Path $root 'python-args.log'
    Write-PythonStub $bin $log $StubExit

    $env:PATH = $bin
    if (Get-Command uv -ErrorAction SilentlyContinue) { throw 'Fixture PATH still exposes uv' }
    if (Get-Command py -ErrorAction SilentlyContinue) { throw 'Fixture PATH still exposes py' }
    if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Fixture PATH is missing python' }

    $failed = $false
    $output = ''
    try {
      $output = & (Join-Path $scripts 'install-pocket-tts.ps1') *>&1 | Out-String
      if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { $failed = $true }
    } catch {
      $failed = $true
      $output = ($_ | Out-String) + $output
    }

    if (-not (Test-Path -LiteralPath $log)) { throw "$Name never invoked the fixture python" }
    $recorded = @(Get-Content -LiteralPath $log | Where-Object { $_ })
    if ($recorded.Count -ne 1) { throw "$Name expected one python invocation, got: $($recorded -join ' | ')" }
    if ($recorded[0] -match '(^|\s)-3(\s|$)') { throw "$Name passed -3 to python: $($recorded[0])" }
    if ($recorded[0] -ne '-m pip install --user pocket-tts') {
      throw "$Name invoked python with unexpected args: $($recorded[0])"
    }

    if ($StubExit -eq 0) {
      if ($failed) { throw "$Name install failed: $output" }
      if ($output -notmatch 'Pocket TTS installed') { throw "$Name succeeded without the success message: $output" }
    } else {
      if (-not $failed) { throw "$Name succeeded after a native failure: $output" }
      if ($output -match 'Pocket TTS installed') { throw "$Name announced success after a native failure: $output" }
    }
  }
  finally {
    $env:PATH = $originalPath
    Set-Location -LiteralPath $repo
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
  }
}

Invoke-InstallerCase 'success' 0
Invoke-InstallerCase 'native-failure' 1
Write-Host 'install-pocket-tts python fallback regression passed'
