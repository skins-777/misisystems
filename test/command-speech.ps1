# Test fixtures only. No microphone, playback or provider requests.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk()"
if($LASTEXITCODE){throw 'Helper build failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=@('mochi','hey mochi','Mochi can you open YouTube','Mochi open Chrome','Mochi can you open Google Chrome','open google chrome','open chrome','open YouTube','search for PewDiePie','click the third video','type hello world','click here','scroll down','click on search','click the search button')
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
 foreach($engine in 'standby','natural'){
   $answers=@(& .\out\MisoVoice.exe $engine @files)
   if($LASTEXITCODE -or $answers.Count -ne $files.Count){throw 'Failed to decode fixtures'}
   "$($v.VoiceInfo.Name) $engine $($answers -join ' | ')"
 }
}
$voice.Dispose()
