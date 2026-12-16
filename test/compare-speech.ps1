# Test fixtures only. No microphone, playback or provider requests.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk()"
if($LASTEXITCODE){throw 'Helper build failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=[ordered]@{
 'hey mochi'='wake'; 'spin'='spin'; 'jump'='jump'; 'go to sleep'='sleep';
 'come here'='come'; 'come over here'='come'; 'can you move out of the way'='away';
 'look at this'='look'; 'what are you doing'='curious'; 'do a little dance'='dance';
 'hello'='hello'; 'thank you'='happy'; 'today is friday'=''; 'open settings'=''
}
foreach($v in $voice.GetInstalledVoices()){
 if(!$v.Enabled -or $v.VoiceInfo.Culture.Name -ne 'en-US'){continue}
 $voice.SelectVoice($v.VoiceInfo.Name)
 $files=foreach($phrase in $phrases.Keys){
   $path=Join-Path (Resolve-Path 'out') ("fixture-"+$phrase.Replace(' ','-')+".pcm")
   $stream=[IO.MemoryStream]::new()
   $voice.SetOutputToAudioStream($stream,$format)
   $voice.Speak($phrase)
   $voice.SetOutputToNull()
   [IO.File]::WriteAllBytes($path,[byte[]]([byte[]]::new(8000)+$stream.ToArray()+[byte[]]::new(32000)))
   $stream.Dispose()
   $path
 }
 foreach($engine in 'local','vosk'){
    $answers=@(& .\out\MisoVoice.exe $engine @files)
    if($LASTEXITCODE -or $answers.Count -ne $files.Count){throw "Failed $engine"}
    $miss=@()
    $i=0
    foreach($phrase in $phrases.Keys){
      if($answers[$i] -ne $phrases[$phrase]){$miss+="$phrase -> $($answers[$i])"}
      $i++
    }
    "$($v.VoiceInfo.Name) $engine $($i-$miss.Count)/$i"
    $miss
 }
}
$voice.Dispose()
