# Offline installer regression. Uses a disposable app root and never touches the real checkout.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$installerSource = Join-Path $repo 'scripts/install-llama.ps1'
if (-not (Test-Path -LiteralPath $installerSource)) { throw "Missing $installerSource" }

function Get-Sha256([string]$Path) {
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function New-ZipFromDirectory([string]$Source, [string]$ZipPath) {
  if (Test-Path -LiteralPath $ZipPath) { Remove-Item -LiteralPath $ZipPath -Force }
  Compress-Archive -Path (Join-Path $Source '*') -DestinationPath $ZipPath -Force
}

function Write-FixtureFile([string]$Path, [string]$Contents) {
  $parent = Split-Path -Parent $Path
  if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
  Set-Content -LiteralPath $Path -Value $Contents -NoNewline
}

function Invoke-InstallerCase([string]$Layout) {
  $root = Join-Path ([IO.Path]::GetTempPath()) ("miso-install-llama-" + [guid]::NewGuid().ToString())
  $realLlama = Join-Path $repo 'out/llama'
  $realBefore = @{}
  if (Test-Path -LiteralPath $realLlama) {
    Get-ChildItem -LiteralPath $realLlama -Recurse -File | ForEach-Object {
      $realBefore[$_.FullName] = Get-Sha256 $_.FullName
    }
  }

  try {
    $scripts = Join-Path $root 'scripts'
    $installDir = Join-Path $root 'out/llama'
    $modelsDir = Join-Path $installDir 'models'
    $fixtures = Join-Path $root 'fixtures'
    New-Item -ItemType Directory -Force -Path $scripts, $installDir, $modelsDir, $fixtures | Out-Null
    Copy-Item -LiteralPath $installerSource -Destination (Join-Path $scripts 'install-llama.ps1')

    $payload = Join-Path $fixtures $Layout
    $serverRel = if ($Layout -eq 'nested') { 'bin/llama-server.exe' } else { 'llama-server.exe' }
    $dllRel = if ($Layout -eq 'nested') { 'bin/ggml.dll' } else { 'ggml.dll' }
    Write-FixtureFile (Join-Path $payload $serverRel) "NEW-SERVER-$Layout"
    Write-FixtureFile (Join-Path $payload $dllRel) "NEW-DLL-$Layout"
    $llamaZip = Join-Path $fixtures "llama-$Layout.zip"
    New-ZipFromDirectory $payload $llamaZip

    $cudartPayload = Join-Path $fixtures 'cudart'
    Write-FixtureFile (Join-Path $cudartPayload 'cudart64_12.dll') "NEW-CUDART-$Layout"
    $cudartZip = Join-Path $fixtures 'cudart.zip'
    New-ZipFromDirectory $cudartPayload $cudartZip

    $llamaHash = Get-Sha256 $llamaZip
    $cudartHash = Get-Sha256 $cudartZip
    $scriptPath = Join-Path $scripts 'install-llama.ps1'
    $scriptText = Get-Content -LiteralPath $scriptPath -Raw
    $cudaHash = 'CD37E242E9178FEDC64B9F8ADF44EFA64FF1FF1D6956834AA794EF4AFC8D99C8'
    $cudartPinned = '8C79A9B226DE4B3CACFD1F83D24F962D0773BE79F1E7B75C6AF4DED7E32AE1D6'
    if ($scriptText -notmatch $cudaHash -or $scriptText -notmatch $cudartPinned) {
      throw 'Copied installer is missing the pinned CUDA checksums'
    }
    $scriptText = $scriptText.Replace($cudaHash, $llamaHash).Replace($cudartPinned, $cudartHash)
    Set-Content -LiteralPath $scriptPath -Value $scriptText -NoNewline

    Write-FixtureFile (Join-Path $installDir 'llama-server.exe') "OLD-SERVER-$Layout"
    Write-FixtureFile (Join-Path $installDir 'ggml.dll') "OLD-DLL-$Layout"
    $weights = Join-Path $modelsDir 'allenai_molmoweb2_4B-Q4_K_M.gguf'
    Write-FixtureFile $weights "KEEP-WEIGHTS-$Layout"
    $weightsHash = Get-Sha256 $weights

    $downloadLog = Join-Path $root 'downloads.log'
    Set-Content -LiteralPath $downloadLog -Value '' -NoNewline
    $mock = @{
      llama = $llamaZip
      cudart = $cudartZip
      model = Join-Path $fixtures 'model.gguf'
      log = $downloadLog
    }
    Write-FixtureFile $mock.model "MOCK-MODEL-$Layout"

    function global:Invoke-WebRequest {
      param(
        [Parameter(Mandatory = $true)][string]$Uri,
        [string]$OutFile
      )
      Add-Content -LiteralPath $mock.log -Value $Uri
      if ($Uri -match 'cudart-llama-bin-win-cuda') {
        Copy-Item -LiteralPath $mock.cudart -Destination $OutFile -Force
        return
      }
      if ($Uri -match 'llama-.*bin-win-cuda') {
        Copy-Item -LiteralPath $mock.llama -Destination $OutFile -Force
        return
      }
      if ($Uri -match 'allenai_molmoweb2_4B-Q4_K_M\.gguf') {
        Copy-Item -LiteralPath $mock.model -Destination $OutFile -Force
        return
      }
      throw "Unexpected download $Uri"
    }

    $output1 = & (Join-Path $scripts 'install-llama.ps1') *>&1 | Out-String
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "First $Layout install failed: $output1" }

    $installedServer = Join-Path $installDir 'llama-server.exe'
    $installedDll = Join-Path $installDir 'ggml.dll'
    $installedCudart = Join-Path $installDir 'cudart64_12.dll'
    if ((Get-Content -LiteralPath $installedServer -Raw) -ne "NEW-SERVER-$Layout") {
      throw "First $Layout install did not copy the archive binary"
    }
    if ((Get-Content -LiteralPath $installedDll -Raw) -ne "NEW-DLL-$Layout") {
      throw "First $Layout install did not copy the archive DLL"
    }
    if ((Get-Content -LiteralPath $installedCudart -Raw) -ne "NEW-CUDART-$Layout") {
      throw "First $Layout install did not copy the CUDA runtime DLL"
    }
    if ((Get-Sha256 $weights) -ne $weightsHash) {
      throw "First $Layout install changed existing weights"
    }

    $output2 = & (Join-Path $scripts 'install-llama.ps1') -DownloadModel -Preset pocket-molmo4b *>&1 | Out-String
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Second $Layout install failed: $output2" }
    if ($output2 -notmatch 'Downloading out/llama/models/allenai_molmoweb2_4B-Q4_K_M\.gguf') {
      throw "Second $Layout install never reached the model step: $output2"
    }
    if ((Get-Content -LiteralPath $installedServer -Raw) -ne "NEW-SERVER-$Layout") {
      throw "Second $Layout install lost the archive binary"
    }
    if ((Get-Content -LiteralPath $installedDll -Raw) -ne "NEW-DLL-$Layout") {
      throw "Second $Layout install lost the archive DLL"
    }
    if ((Get-Sha256 $weights) -ne $weightsHash) {
      throw "Second $Layout install changed existing weights"
    }
    if ((Get-Content -LiteralPath $weights -Raw) -ne "KEEP-WEIGHTS-$Layout") {
      throw "Second $Layout install replaced existing weights"
    }

    $downloads = @(Get-Content -LiteralPath $downloadLog | Where-Object { $_ })
    $unexpected = @($downloads | Where-Object {
      $_ -notmatch 'llama-.*bin-win-cuda' -and
      $_ -notmatch 'cudart-llama-bin-win-cuda' -and
      $_ -notmatch 'allenai_molmoweb2_4B-Q4_K_M\.gguf'
    })
    if ($unexpected.Count -gt 0) {
      throw "Installer requested an unexpected download: $($unexpected -join ', ')"
    }
  }
  finally {
    Set-Location -LiteralPath $repo
    Remove-Item -LiteralPath Function:\Invoke-WebRequest -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $realLlama) {
      Get-ChildItem -LiteralPath $realLlama -Recurse -File | ForEach-Object {
        if (-not $realBefore.ContainsKey($_.FullName) -or $realBefore[$_.FullName] -ne (Get-Sha256 $_.FullName)) {
          throw "Installer regression touched the real checkout path $($_.FullName)"
        }
      }
      foreach ($path in $realBefore.Keys) {
        if (-not (Test-Path -LiteralPath $path)) { throw "Installer regression removed $path" }
      }
    }
    elseif ($realBefore.Count -gt 0) {
      throw 'Installer regression removed the real out/llama directory'
    }
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
  }
}

Invoke-InstallerCase 'flat'
Invoke-InstallerCase 'nested'
Write-Host 'install-llama rerun regression passed'
