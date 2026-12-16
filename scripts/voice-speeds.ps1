# Generate reproducible, local synthetic speech fixtures. No microphone.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.Speech
$suite=if($env:MISO_NEW_SPEECH){'speeds-extra'}else{'speeds'}
$output=Join-Path (Resolve-Path 'out') $suite
New-Item -ItemType Directory -Force -Path $output | Out-Null
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$phrases=@(
  'Hey Mochi, can you skip to two minutes and thirty seconds?',
  'Go back ten seconds in the video.',
  'Fast forward by forty-five seconds, please.',
  'Jump to one twenty three.',
  'Could you take me to 3:05 in this video?',
  'Rewind a minute and fifteen seconds.',
  'Can you open a new YouTube tab?',
  'Skip to the beginning of the video.',
  'Please do not skip ahead thirty seconds.',
  'I said go to 2:30, not rewind.'
)
$rates=@(@{label='normal';value=0},@{label='fast';value=4})
if($env:MISO_NEW_SPEECH){
  $phrases=@(
    'Skip to two thirty.',
    'Please go back by ten seconds.',
    'Skip ahead forty five seconds.',
    'Go to one minute and twenty three seconds.',
    'Jump to three minutes and five seconds.',
    'Go backwards seventy five seconds.',
    'Could we open a tab for YouTube please?',
    'Go to the start of this video.',
    'Never skip ahead fifteen seconds.',
    'Do not go to the next tab.'
  )
  $rates=@(@{label='normal';value=1},@{label='fast';value=5})
}
$voices=@($voice.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'en-US'} | Select-Object -First 2)
if($voices.Count -lt 2){throw 'Need two installed en-US System.Speech voices'}
$manifest=@()
foreach($v in $voices){
  $voice.SelectVoice($v.VoiceInfo.Name)
  foreach($rate in $rates){
    $voice.Rate=$rate.value
    for($i=0;$i -lt $phrases.Count;$i++){
      $stream=[IO.MemoryStream]::new()
      $voice.SetOutputToAudioStream($stream,$format)
      $voice.Speak($phrases[$i])
      $voice.SetOutputToNull()
      $raw=$stream.ToArray()
      $speaker=($v.VoiceInfo.Name -replace '[^A-Za-z0-9]+','-').Trim('-')
      $path="out/$suite/{0}-{1}-{2:D2}.pcm" -f $speaker,$rate.label,$i
      [IO.File]::WriteAllBytes((Join-Path (Get-Location) $path),[byte[]]([byte[]]::new(8000)+$raw+[byte[]]::new(24000)))
      $manifest+=@{path=$path;text=$phrases[$i];rate=$rate.label;voice=$v.VoiceInfo.Name}
      $stream.Dispose()
    }
  }
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 (Join-Path $output 'cases.json')
$voice.Dispose()
"Generated $($manifest.Count) fixtures from $($voices.Count) en-US voices at rates $($rates.label -join ', ')"
