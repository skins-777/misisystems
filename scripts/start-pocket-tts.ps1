# Start Pocket TTS on 127.0.0.1. PowerShell 7.
param([int]$Port=8000)
$ErrorActionPreference='Stop'
$cmd=Get-Command pocket-tts -ErrorAction SilentlyContinue
if(-not $cmd){throw 'Pocket TTS is not installed. Run ./scripts/install-pocket-tts.ps1 first.'}
Write-Host "Starting Pocket TTS on 127.0.0.1:$Port"
& $cmd.Source serve --host 127.0.0.1 --port $Port
