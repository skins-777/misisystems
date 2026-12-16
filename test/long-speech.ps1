# Offline PCM fixtures only. Insert known pauses between spoken clauses.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk({fixture:true})"
if($LASTEXITCODE){throw 'Build failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=@(
 'can you please open|a new tab in google chrome',
 'click on the plus sign|at the top of the screen',
 'could you skip to|two minutes and thirty seconds',
 'can you click on my account|in the middle of the screen',
 'skip forward|thirty seconds',
 'go back|ten seconds',
 'jump to one twenty three',
 'move to the top right corner',
 'open a new tab',
 'switch to the next tab',
 'click the first account',
 'skip to the beginning of the video',
 'go to the previous tab',
 'please do not open|a new tab',
 'watch me',
 'yes and learn that'
)
$rows=@()
try{
 foreach($v in $voice.GetInstalledVoices()){
  if(!$v.Enabled -or $v.VoiceInfo.Culture.Name -ne 'en-US'){continue}
  $voice.SelectVoice($v.VoiceInfo.Name)
  $files=foreach($phrase in $phrases){
    $buffer=[IO.MemoryStream]::new()
    $buffer.Write([byte[]]::new(8000),0,8000)
    foreach($part in $phrase.Split('|')){
      $stream=[IO.MemoryStream]::new()
      $voice.SetOutputToAudioStream($stream,$format)
      $voice.Speak($part)
      $voice.SetOutputToNull()
      $data=$stream.ToArray()
      $end=$data.Length
      while($end -gt 2 -and [Math]::Abs([int][BitConverter]::ToInt16($data,$end-2)) -lt 150){$end-=2}
      $buffer.Write($data,0,$end)
      $buffer.Write([byte[]]::new(28800),0,28800)
      $stream.Dispose()
    }
    $buffer.Write([byte[]]::new(54400),0,54400)
    $path=Join-Path (Resolve-Path 'out') ("pause-"+[array]::IndexOf($phrases,$phrase)+".pcm")
    [IO.File]::WriteAllBytes($path,$buffer.ToArray())
    $buffer.Dispose()
    $path
  }
  $answers=@(& .\out\MisoVoice-test.exe natural @files)
  if($LASTEXITCODE -or $answers.Count -ne $files.Count){throw 'Decoding failed'}
  if($env:MISO_COMPARE_ORIGINAL){$baseline=@(& .\out\MisoVoice.exe natural @files)}
  for($i=0;$i -lt $phrases.Count;$i++){
    $rows+=[PSCustomObject]@{speaker=$v.VoiceInfo.Name;phrase=$phrases[$i];result=$answers[$i];before=$(if($baseline){$baseline[$i]})}
  }
 }
}finally{$voice.Dispose()}
$rows | ConvertTo-Json | Set-Content -Encoding utf8 out/speech-eval.json
$rows | Group-Object phrase | ForEach-Object { "$($_.Name) -> $(($_.Group.result | Sort-Object -Unique) -join '; ')" }
if(!$rows.Count -or ($rows | Where-Object {$_.result -match ' / '})){throw 'Unexpected split or no voices'}
