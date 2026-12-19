# Install Kyutai Pocket TTS for local CPU speech. PowerShell 7.
# Does not start the server and is never run by pnpm test.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$uv=Get-Command uv -ErrorAction SilentlyContinue
$py= if(Get-Command py -ErrorAction SilentlyContinue){'py'}elseif(Get-Command python -ErrorAction SilentlyContinue){'python'}else{$null}
if($uv){
  uv tool install pocket-tts
  if($LASTEXITCODE){throw 'Pocket TTS install failed'}
}elseif($py -eq 'py'){
  & py -3 -m pip install --user pocket-tts
  if($LASTEXITCODE){throw 'Pocket TTS install failed'}
}elseif($py){
  & python -m pip install --user pocket-tts
  if($LASTEXITCODE){throw 'Pocket TTS install failed'}
}else{
  throw 'Install Python 3 or uv, then rerun ./scripts/install-pocket-tts.ps1'
}
'Pocket TTS installed. Start it with ./scripts/start-pocket-tts.ps1. The first start may download the local voice model into the user cache.'
