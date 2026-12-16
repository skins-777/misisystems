Set-Location (Join-Path $PSScriptRoot '..')
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force out/minilm | Out-Null
$base='https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9'
curl.exe -fsSL --retry 2 "$base/vocab.txt" -o out/minilm/vocab.txt
curl.exe -fsSL --retry 2 "$base/onnx/model_quantized.onnx" -o out/minilm/model.onnx
if((Get-FileHash out/minilm/model.onnx).Hash -ne 'AFDB6F1A0E45B715D0BB9B11772F032C399BABD23BFC31FED1C170AFC848BDB1'){ throw 'Invalid model hash' }
if((Get-FileHash out/minilm/vocab.txt).Hash -ne '07ECED375CEC144D27C900241F3E339478DEC958F92FDDBC551F295C992038A3'){ throw 'Invalid vocabulary hash' }
