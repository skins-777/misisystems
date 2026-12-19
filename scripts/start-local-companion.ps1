# Start the local brain and Pocket TTS if they are installed. PowerShell 7.
param(
  [ValidateSet('miso','mochi')]
  [string]$Profile='miso'
)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$llama=Join-Path $PSScriptRoot 'start-llama.ps1'
$tts=Join-Path $PSScriptRoot 'start-pocket-tts.ps1'
Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile','-File',$llama,'-Profile',$Profile) -WorkingDirectory (Get-Location)
if(Get-Command pocket-tts -ErrorAction SilentlyContinue){
  Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile','-File',$tts) -WorkingDirectory (Get-Location)
}else{
  Write-Host 'Pocket TTS is not installed. Miso will show replies as text until a local voice is available.'
}
'Local companion servers were launched on 127.0.0.1 when the matching tools were present.'
