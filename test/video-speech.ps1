# Test fixtures only. No microphone, playback or provider requests.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk()"
if($LASTEXITCODE){throw 'Helper build failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=@('mochi','hey mochi','Mochi can you open YouTube','Mochi click on the first video','hey Mochi play the first video','click on the first video','open the first video','play the first one','could you click on the third video','click on the second result','do not click the first video','you are in my way')
if($env:MISO_SITE_FIXTURES){
 $phrases=@('can we open a YouTube tab','can we opened a you tube tab','could you open YouTube in a new tab','open a new tab for Google','do not open a YouTube tab')
}elseif($env:MISO_TITLE_FIXTURES){
 $phrases=@('can you click the video I spent five years building the game I actually wanted to play','open the video called building the game I wanted','click the fifth video')
}elseif($env:MISO_CONTEXT_FIXTURES){
 $phrases=@('click my account','in the middle where it says Gio','the one that says Gio in the middle','where it says Gio','in the center','yes')
}elseif($env:MISO_SPELL_FIXTURES){
 $phrases=@('G I O','A B C','M A X','J O E','G','I','O','spell name','click the black circle','click on my account in the middle of the screen')
}elseif($env:MISO_POINT_FIXTURES){
 $phrases=@('click Gio','click G I O','can you click the first account','move top left','go to the top right corner','yes','no')
}
foreach($v in $voice.GetInstalledVoices()){
 if(!$v.Enabled -or $v.VoiceInfo.Culture.Name -ne 'en-US'){continue}
 $voice.SelectVoice($v.VoiceInfo.Name)
 $files=foreach($phrase in $phrases){
   $path=Join-Path (Resolve-Path 'out') ("fixture-"+$phrase.Replace(' ','-')+".pcm")
   $stream=[IO.MemoryStream]::new()
   $voice.SetOutputToAudioStream($stream,$format)
   $voice.Speak($phrase)
   $voice.SetOutputToNull()
   [IO.File]::WriteAllBytes($path,[byte[]]([byte[]]::new(8000)+$stream.ToArray()+[byte[]]::new(32000)))
   $stream.Dispose()
   $path
 }
 foreach($engine in 'standby','natural','letters'){
   if(($env:MISO_CONTEXT_FIXTURES -or $env:MISO_TITLE_FIXTURES -or $env:MISO_SITE_FIXTURES) -and $engine -ne 'natural'){continue}
   if($env:MISO_SPELL_FIXTURES -and $engine -eq 'standby'){continue}
   if(!$env:MISO_SPELL_FIXTURES -and $engine -eq 'letters'){continue}
   if($env:MISO_POINT_FIXTURES -and $engine -eq 'standby'){continue}
   $answers=@(& .\out\MisoVoice.exe $engine @files)
   if($LASTEXITCODE -or $answers.Count -ne $files.Count){throw 'Failed to decode fixtures'}
   "$($v.VoiceInfo.Name) $engine $($answers -join ' | ')"
   if($env:MISO_SITE_FIXTURES){
     node test/site-score.mjs @answers
     if($LASTEXITCODE){throw 'Unexpected site intent from synthetic speech'}
   }
 }
}
$voice.Dispose()
