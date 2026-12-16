Set-Location (Join-Path $PSScriptRoot '..')
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force out/vosk | Out-Null
curl.exe -fsSL --retry 2 https://files.pythonhosted.org/packages/c0/4c/deb0861f7da9696f8a255f1731bb73e9412cca29c4b3888a3fcb2a930a59/vosk-0.3.45-py3-none-win_amd64.whl -o out/vosk/runtime.zip
if((Get-FileHash out/vosk/runtime.zip).Hash -ne '6994ddc68556c7e5730c3b6f6bad13320e3519b13ce3ed2aa25a86724e7c10ac'){ throw 'Invalid runtime hash' }
Expand-Archive out/vosk/runtime.zip out/vosk/runtime -Force
Get-ChildItem out/vosk/runtime/vosk -Filter *.dll | Select-Object Name,Length
curl.exe -fsSL --retry 2 https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip -o out/vosk/model.zip
if((Get-FileHash out/vosk/model.zip).Hash -ne '30F26242C4EB449F948E42CB302DD7A686CB29A3423A8367F99FF41780942498'){ throw 'Invalid model hash' }
Expand-Archive out/vosk/model.zip out/vosk -Force
