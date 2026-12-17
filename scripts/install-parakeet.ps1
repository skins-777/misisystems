# Pinned Sherpa-ONNX Parakeet TDT 0.6B v2 int8 for optional second listens. PowerShell 7.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir=New-Item -ItemType Directory -Force 'out/parakeet'
$subdir=Join-Path $dir 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8'
$archive=Join-Path $dir 'sherpa-parakeet-tdt-06b-v2-int8.tar.bz2'
function Save-VerifiedFile([string]$url,[string]$file,[string]$hash){
  if((Test-Path -LiteralPath $file) -and (Get-FileHash -LiteralPath $file).Hash -eq $hash){return}
  Invoke-WebRequest -Uri $url -OutFile "$file.part"
  if((Get-FileHash -LiteralPath "$file.part").Hash -ne $hash){throw "Checksum mismatch for $file"}
  Move-Item -LiteralPath "$file.part" -Destination $file -Force
}
$need= @('encoder.int8.onnx','decoder.int8.onnx','joiner.int8.onnx','tokens.txt') | Where-Object { -not (Test-Path -LiteralPath (Join-Path $subdir $_)) }
if($need.Count){
  Save-VerifiedFile 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2' $archive '6FC4426B54AA549A0019B8A75B8DEA59164E71790A37AC56A045AD57F915F714'
  if(Test-Path -LiteralPath $subdir){Remove-Item -LiteralPath $subdir -Recurse -Force}
  tar -xjf $archive -C $dir
}
$missing= @('encoder.int8.onnx','decoder.int8.onnx','joiner.int8.onnx','tokens.txt') | Where-Object { -not (Test-Path -LiteralPath (Join-Path $subdir $_)) }
if($missing.Count){throw "Parakeet model incomplete: $($missing -join ', ')"}
$py = if(Get-Command py -ErrorAction SilentlyContinue){'py'}elseif(Get-Command python -ErrorAction SilentlyContinue){'python'}else{throw 'Python 3 is required for Parakeet second listens'}
& $py -3 -c "import sherpa_onnx" 2>$null
if($LASTEXITCODE -ne 0){
  & $py -3 -m pip install --user -q sherpa-onnx onnxruntime numpy
  & $py -3 -c "import sherpa_onnx"
  if($LASTEXITCODE -ne 0){throw 'sherpa-onnx install failed'}
}
'Parakeet 0.6B installed. Set MISO_PARAKEET_SECOND=1 and restart Mochi to use it for second listens (whisper remains default without the flag).'