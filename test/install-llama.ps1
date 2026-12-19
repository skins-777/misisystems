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

function Get-DownloadCount([string]$LogPath, [string]$Pattern) {
  @(Get-Content -LiteralPath $LogPath | Where-Object { $_ -match $Pattern }).Count
}

function Invoke-InstallerCase([string]$Layout) {
  $root = Join-Path ([IO.Path]::GetTempPath()) ("miso-install-llama-" + [guid]::NewGuid().ToString())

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
    $otherWeights = Join-Path $modelsDir 'molmoweb2_2B-Q4_K_M.gguf'
    $requestedWeights = Join-Path $modelsDir 'allenai_molmoweb2_4B-Q4_K_M.gguf'
    Write-FixtureFile $otherWeights "KEEP-OTHER-WEIGHTS-$Layout"
    $otherHash = Get-Sha256 $otherWeights
    if (Test-Path -LiteralPath $requestedWeights) {
      throw "Fixture unexpectedly already has the requested model for $Layout"
    }

    $downloadLog = Join-Path $root 'downloads.log'
    Set-Content -LiteralPath $downloadLog -Value '' -NoNewline
    $mockModelBytes = "MOCK-MODEL-$Layout"
    $mock = @{
      llama = $llamaZip
      cudart = $cudartZip
      model = Join-Path $fixtures 'model.gguf'
      log = $downloadLog
    }
    Write-FixtureFile $mock.model $mockModelBytes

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
    if ((Get-Sha256 $otherWeights) -ne $otherHash) {
      throw "First $Layout install changed the unrelated model"
    }
    if (Test-Path -LiteralPath $requestedWeights) {
      throw "First $Layout install fetched a model without -DownloadModel"
    }
    if ((Get-DownloadCount $downloadLog 'allenai_molmoweb2_4B-Q4_K_M\.gguf') -ne 0) {
      throw "First $Layout install requested the model download"
    }

    $output2 = & (Join-Path $scripts 'install-llama.ps1') -DownloadModel -Preset pocket-molmo4b *>&1 | Out-String
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Second $Layout install failed: $output2" }
    if ((Get-DownloadCount $downloadLog 'allenai_molmoweb2_4B-Q4_K_M\.gguf') -ne 1) {
      throw "Second $Layout install did not fetch the missing requested model once"
    }
    if (-not (Test-Path -LiteralPath $requestedWeights)) {
      throw "Second $Layout install did not write the requested model"
    }
    if ((Get-Content -LiteralPath $requestedWeights -Raw) -ne $mockModelBytes) {
      throw "Second $Layout install wrote unexpected requested-model bytes"
    }
    $requestedHash = Get-Sha256 $requestedWeights
    if ((Get-Content -LiteralPath $installedServer -Raw) -ne "NEW-SERVER-$Layout") {
      throw "Second $Layout install lost the archive binary"
    }
    if ((Get-Content -LiteralPath $installedDll -Raw) -ne "NEW-DLL-$Layout") {
      throw "Second $Layout install lost the archive DLL"
    }
    if ((Get-Sha256 $otherWeights) -ne $otherHash) {
      throw "Second $Layout install changed the unrelated model"
    }
    if ((Get-Content -LiteralPath $otherWeights -Raw) -ne "KEEP-OTHER-WEIGHTS-$Layout") {
      throw "Second $Layout install replaced the unrelated model"
    }

    $output3 = & (Join-Path $scripts 'install-llama.ps1') -DownloadModel -Preset pocket-molmo4b *>&1 | Out-String
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Third $Layout install failed: $output3" }
    if ((Get-DownloadCount $downloadLog 'allenai_molmoweb2_4B-Q4_K_M\.gguf') -ne 1) {
      throw "Third $Layout install fetched the requested model again"
    }
    if ((Get-Sha256 $requestedWeights) -ne $requestedHash) {
      throw "Third $Layout install overwrote the requested model"
    }
    if ((Get-Content -LiteralPath $requestedWeights -Raw) -ne $mockModelBytes) {
      throw "Third $Layout install changed the requested-model bytes"
    }
    if ((Get-Sha256 $otherWeights) -ne $otherHash) {
      throw "Third $Layout install overwrote the unrelated model"
    }
    if ((Get-Content -LiteralPath $otherWeights -Raw) -ne "KEEP-OTHER-WEIGHTS-$Layout") {
      throw "Third $Layout install replaced the unrelated model"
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
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
  }
}

Invoke-InstallerCase 'flat'
Invoke-InstallerCase 'nested'
Write-Host 'install-llama rerun regression passed'
