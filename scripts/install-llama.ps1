# Pinned llama.cpp Windows build for the local brain. PowerShell 7.
# Does not download GGUF weights unless -DownloadModel is set.
param(
  [switch]$Cpu,
  [switch]$DownloadModel,
  [ValidateSet('pocket-molmo4b','haru-molmo2b','qwen-coder')]
  [string]$Preset='pocket-molmo4b'
)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir=New-Item -ItemType Directory -Force 'out/llama'
New-Item -ItemType Directory -Force 'out/llama/models' | Out-Null
function Save-VerifiedFile([string]$url,[string]$file,[string]$hash){
  if((Test-Path -LiteralPath $file) -and (Get-FileHash -LiteralPath $file).Hash -eq $hash){return}
  Invoke-WebRequest -Uri $url -OutFile "$file.part"
  if((Get-FileHash -LiteralPath "$file.part").Hash -ne $hash){throw "Checksum mismatch for $file"}
  Move-Item -LiteralPath "$file.part" -Destination $file -Force
}
$tag='b13494'
if($Cpu){
  Save-VerifiedFile "https://github.com/ggml-org/llama.cpp/releases/download/$tag/llama-$tag-bin-win-cpu-x64.zip" "$dir/llama.zip" '60D3182C9EF369847771545E47A28904823E3309CA5C36044F1AB503C00ACF9F'
}else{
  Save-VerifiedFile "https://github.com/ggml-org/llama.cpp/releases/download/$tag/llama-$tag-bin-win-cuda-12.4-x64.zip" "$dir/llama.zip" 'CD37E242E9178FEDC64B9F8ADF44EFA64FF1FF1D6956834AA794EF4AFC8D99C8'
  Save-VerifiedFile "https://github.com/ggml-org/llama.cpp/releases/download/$tag/cudart-llama-bin-win-cuda-12.4-x64.zip" "$dir/cudart.zip" '8C79A9B226DE4B3CACFD1F83D24F962D0773BE79F1E7B75C6AF4DED7E32AE1D6'
}
$extract=Join-Path ([IO.Path]::GetTempPath()) ('llama-extract-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Force -Path $extract | Out-Null
try {
  if(-not $Cpu){
    Expand-Archive -LiteralPath "$dir/cudart.zip" -DestinationPath $extract -Force
  }
  Expand-Archive -LiteralPath "$dir/llama.zip" -DestinationPath $extract -Force
  $server=Get-ChildItem -LiteralPath $extract -Filter 'llama-server.exe' -Recurse | Select-Object -First 1
  if(-not $server){throw 'llama-server.exe was not found in the llama.cpp archive'}
  Copy-Item -LiteralPath $server.FullName -Destination "$dir/llama-server.exe" -Force
  Get-ChildItem -LiteralPath $extract -Filter '*.dll' -Recurse | Copy-Item -Destination $dir -Force
} finally {
  if(Test-Path -LiteralPath $extract){Remove-Item -LiteralPath $extract -Recurse -Force}
}
if($DownloadModel){
  $models=@{
    'pocket-molmo4b'=@{
      url='https://huggingface.co/bartowski/allenai_molmoweb2_4B-GGUF/resolve/main/allenai_molmoweb2_4B-Q4_K_M.gguf'
      file='out/llama/models/allenai_molmoweb2_4B-Q4_K_M.gguf'
    }
    'haru-molmo2b'=@{
      url='https://huggingface.co/bartowski/molmoweb2_2B-GGUF/resolve/main/molmoweb2_2B-Q4_K_M.gguf'
      file='out/llama/models/molmoweb2_2B-Q4_K_M.gguf'
    }
    'qwen-coder'=@{
      url='https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf'
      file='out/llama/models/Qwen3-8B-Q4_K_M.gguf'
    }
  }
  $pick=$models[$Preset]
  Write-Host "Downloading $($pick.file). This is optional and can take a while."
  if(-not (Test-Path -LiteralPath $pick.file)){
    Invoke-WebRequest -Uri $pick.url -OutFile "$($pick.file).part"
    Move-Item -LiteralPath "$($pick.file).part" -Destination $pick.file -Force
  }
}
'Local llama-server installed under out/llama. Start it with ./scripts/start-llama.ps1. Weights stay optional and are never downloaded by pnpm test.'
