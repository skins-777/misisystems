$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk({fixture:true})"
if($LASTEXITCODE){throw 'Build failed'}
$helper=(Resolve-Path 'out/MisoVoice-test.exe').Path
$profile=Join-Path (Resolve-Path out) 'chrome-media-fixture'
$chrome=Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
$before=(& $helper chrome before).Trim().Split(' ')
$url=([uri](Resolve-Path 'test/chrome-player.html').Path).AbsoluteUri
$browser=Start-Process -FilePath $chrome -WindowStyle Hidden -ArgumentList @("--user-data-dir=""$profile""",'--no-first-run','--no-default-browser-check','--disable-sync','--mute-audio','--new-window','--start-maximized',$url) -PassThru
function Invoke-FixtureAction([string]$action,[string]$value=''){
 $browser.Refresh()
 if($browser.HasExited -or $browser.MainWindowHandle -ne $handle){throw 'Test window lost'}
 $result=$value | & $helper desktop $action $handle
 if($LASTEXITCODE){throw "Failed $action"}
 return $result
}
function Test-Action([string]$action,[string]$value,[string]$expected){
 $actual=Invoke-FixtureAction $action $value
 "$action $value => $actual"
 if($actual -ne $expected){throw "Expected $expected"}
}
function Test-Time([int]$seconds){
 for($j=0;$j -lt 25;$j++){
   Start-Sleep -Milliseconds 100
   $browser.Refresh()
   if($browser.MainWindowTitle -like "Miso playback fixture $seconds seconds*"){return}
 }
 throw "Player did not reach $seconds"
}
try{
 $null=& $helper chrome present @before
 for($i=0;$i -lt 65;$i++){
   Start-Sleep -Milliseconds 450
   $browser.Refresh()
   $handle=$browser.MainWindowHandle
   if($handle -and $browser.MainWindowTitle -like 'Miso playback fixture*' -and (& $helper identity).Split('_')[0] -eq "$handle"){break}
 }
 if(!$handle -or $browser.MainWindowTitle -notlike 'Miso playback fixture*'){throw 'Fixture did not launch'}
 Test-Time 0
 Test-Action tabs '' 'tabs 1 0'
 if($env:MISO_SITE_TEST){
   Test-Action sitetab 'open' 'opened'
   Test-Action tabs '' 'tabs 2 1'
   Test-Action switchtab 'previous' 'switched'
   Test-Time 0
   Write-Output 'Confirmed YouTube in a new tab and the original media tab intact'
   return
 }
 Test-Action seek '150' 'time 150'
 Test-Time 150
 Test-Action relative '-10' 'time 140'
 Test-Time 140
 Test-Action relative '30' 'time 170'
 Test-Time 170
 Test-Action seek '301' 'pastend'
 Test-Time 170
 Test-Action newtab '' 'opened'
 Test-Action tabs '' 'tabs 2 1'
 Test-Action switchtab 'previous' 'switched'
 Test-Time 170
 $button=Invoke-FixtureAction locate 'new tab'
 if($button -notlike 'found *'){throw "No plus button ($button)"}
 $key=$button.Split(' ')[1]
 $result='new tab' | & $helper desktop confirm $handle $key
 if($result -ne 'clicked'){throw "Plus failed ($result)"}
 Start-Sleep -Milliseconds 550
 Test-Action tabs '' 'tabs 3 2'
 Test-Action switchtab '1' 'switched'
 Test-Time 170
 Test-Action switchtab 'next' 'switched'
 Test-Action switchtab 'last' 'switched'
 Test-Action switchtab '7' 'shorttab'
 'Verified actual media times and active tabs in isolated Chrome'
}finally{
 $browser.Refresh()
 if(!$browser.HasExited){$null=$browser.CloseMainWindow()}
}
