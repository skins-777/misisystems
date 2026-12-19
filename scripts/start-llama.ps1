# Start the local OpenAI-compatible brain on 127.0.0.1. PowerShell 7.
param(
  [ValidateSet('miso','mochi')]
  [string]$Profile='miso',
  [string]$Preset='',
  [string]$ModelPath='',
  [int]$Port=8080
)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$profileJson=Get-Content -LiteralPath "profiles/$Profile.json" -Raw | ConvertFrom-Json
if(-not $Preset){$Preset=$profileJson.defaultPreset}
$presetJson=$profileJson.presets.$Preset
if(-not $presetJson){throw "Unknown preset $Preset for profile $Profile"}
$server=Join-Path (Get-Location) 'out/llama/llama-server.exe'
if(-not (Test-Path -LiteralPath $server)){
  $found=Get-Command llama-server.exe -ErrorAction SilentlyContinue
  if($found){$server=$found.Source}else{throw 'Install llama-server first with ./scripts/install-llama.ps1'}
}
if(-not $ModelPath){
  $gguf=$presetJson.brain.gguf
  $ModelPath=Join-Path (Get-Location) "out/llama/models/$gguf"
}
if(-not (Test-Path -LiteralPath $ModelPath)){
  throw "Missing model file $ModelPath. Download it yourself or rerun ./scripts/install-llama.ps1 -DownloadModel -Preset $Preset. Qwen3-VL-4B is a drop-in fallback if you place that GGUF here and pass -ModelPath."
}
$ngl=[int]$presetJson.brain.ngl
Write-Host "Starting llama-server on 127.0.0.1:$Port with $ModelPath (ngl=$ngl)"
& $server -m $ModelPath --host 127.0.0.1 --port $Port -ngl $ngl --no-webui
