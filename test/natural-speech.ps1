# Test fixtures only. No microphone, playback or provider requests.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk()"
if($LASTEXITCODE){throw 'Helper build failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=@('hey mochi','mochi can you open youtube','hey mochi can you open youtube','can you open youtube','search for pewdiepie','search for pew die pie','click the third video','can you play the second one','you are in my way','get a little closer','please do a twirl','could you go to the corner','would you mind moving aside','can you dance for me','i need some space','can you scoot over a little','you are blocking the button','i love dancing','please do not jump','show me your best dance moves')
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
 $answers=@(& .\out\MisoVoice.exe natural @files)
 if($LASTEXITCODE -or $answers.Count -ne $files.Count){throw 'Failed to decode fixtures'}
 "$($v.VoiceInfo.Name)"
 $answers -join ' | '
}
$voice.Dispose()
