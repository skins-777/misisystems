# Pinned CPU build and English model, local only. Run with PowerShell 7.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir=New-Item -ItemType Directory -Force 'out/whisper'
function Save-VerifiedFile([string]$url,[string]$file,[string]$hash){
  if((Test-Path -LiteralPath $file) -and (Get-FileHash -LiteralPath $file).Hash -eq $hash){return}
  Invoke-WebRequest -Uri $url -OutFile "$file.part"
  if((Get-FileHash -LiteralPath "$file.part").Hash -ne $hash){throw "Checksum mismatch for $file"}
  Move-Item -LiteralPath "$file.part" -Destination $file -Force
}
Save-VerifiedFile 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip' "$dir/x64.zip" 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b'
Save-VerifiedFile 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin' "$dir/ggml-base.en.bin" 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002'
Expand-Archive -LiteralPath "$dir/x64.zip" -DestinationPath "$dir/cpu" -Force
'Local English Whisper installed. Restart Mochi to enable second listens.'
