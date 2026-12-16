$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk({fixture:true})"
if($LASTEXITCODE){throw 'Native build failed'}
$profile=Join-Path (Resolve-Path out) 'chrome-fixture'
$exe=Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
$helper=(Resolve-Path 'out/MisoVoice-test.exe').Path
$before=(& $helper chrome before).Trim().Split(' ')
$search='PewDiePie'
if($env:MISO_TITLE_TEST){$search='I spent 5 years building the game I actually wanted to play'}
$url='https://www.youtube.com/results?search_query='+[uri]::EscapeDataString($search)
$browser=Start-Process -FilePath $exe -WindowStyle Hidden -ArgumentList @("--user-data-dir=""$profile""",'--no-first-run','--no-default-browser-check','--mute-audio','--new-window','--start-maximized',$url) -PassThru
try {
 $maximized=& $helper chrome present @before
 Write-Output "Window maximized on requesting display: $maximized"
 for($i=0;$i -lt 22;$i++){
    Start-Sleep -Milliseconds 900
    $browser.Refresh()
    $handle=$browser.MainWindowHandle
    if(!$handle -or $browser.MainWindowTitle -notmatch 'YouTube'){continue}
    if("$handle" -ne "$maximized"){throw 'Wrong Chrome window or wrong display'}
    $result='0' | & $helper desktop inspect $handle
    if($result -like 'found *'){break}
    if($result -eq 'changed'){break}
 }
 if($result -notlike 'found *'){throw 'First result unavailable'}
 if($env:MISO_TITLE_TEST){
   for($i=0;$i -lt 50 -and (& $helper identity).Split('_')[0] -ne "$handle";$i++){
     Start-Sleep -Milliseconds 650
   }
   $title=$search.Replace('5','five')
   for($i=0;$i -lt 6;$i++){
     $preview=$title | & $helper desktop title $handle
     if($preview -like 'found *'){break}
     Write-Output "Title scan $preview"
     Start-Sleep -Milliseconds 900
   }
   if($preview -notlike 'found *'){throw "Title not located ($preview)"}
   $key=$preview.Split(' ')[1]
   Write-Output 'Located spoken title in Chrome'
   $negative=$title | & $helper desktop confirmtitle $handle 'wrong-key'
   if($negative -ne 'changed'){throw 'Did not reject changed selection'}
   $clicked=$title | & $helper desktop confirmtitle $handle $key
   if($clicked -ne 'clicked'){throw "Title click failed ($clicked)"}
   for($i=0;$i -lt 22;$i++){
     Start-Sleep -Milliseconds 450
     $browser.Refresh()
     if($browser.MainWindowTitle -notlike '*YouTube*' -or $browser.MainWindowTitle -like '*YouTube Search*'){continue}
     $page=& $helper desktop results $handle
     if($page -eq 'page' -and $browser.MainWindowTitle -match '(5|five) years.*(game|play)'){
       Write-Output "Confirmed title after navigation $($browser.MainWindowTitle)"
       return
     }
   }
   throw 'Could not verify matching video after click'
 }
 $expected=$result.Substring(6)
 Write-Output 'First regular video located'
 $focus=(& $helper identity).Split('_')[0]
 if($focus -eq "$handle"){
    $outcome='0' | & $helper desktop video $handle
 }elseif($focus -eq $before[2]){
    $outcome='0' | & $helper desktop video $focus $handle
 }else{throw 'Focus changed during test'}
 Write-Output "Video selection result: $outcome"
 if($outcome -eq "video $expected"){
    Start-Process -FilePath $exe -WindowStyle Hidden -ArgumentList @("--user-data-dir=""$profile""",'--mute-audio','--start-maximized',"https://www.youtube.com/watch?v=$expected")
 }elseif($outcome -ne 'clicked'){throw 'Chrome did not invoke the result'}
 for($i=0;$i -lt 15;$i++){
    Start-Sleep -Milliseconds 450
    $verified=$expected | & $helper desktop verify $handle
    if($verified -eq 'verified'){break}
 }
 if($verified -ne 'verified'){throw 'Navigation did not reach the expected first result'}
 Write-Output 'Confirmed the watch page URL matches the first result'
 if($env:MISO_SEEK_TEST){
    for($i=0;$i -lt 40 -and (& $helper identity).Split('_')[0] -ne "$handle";$i++){
      Start-Sleep -Milliseconds 650
    }
    for($i=0;$i -lt 12;$i++){
      Start-Sleep -Milliseconds 1000
      if((& $helper identity).Split('_')[0] -ne "$handle"){throw 'Fixture lost foreground focus before seek'}
      $seek='150' | & $helper desktop seek $handle
      Write-Output "YouTube seek => $seek"
      if($seek -notin 'changed','player'){break}
    }
    if($seek -ne 'time 150'){
      if($env:MISO_INSPECT_TEST){ Start-Sleep -Seconds 30 }
      throw 'YouTube seek was not verified'
    }
    Start-Sleep -Milliseconds 600
    $again='83' | & $helper desktop seek $handle
    Write-Output "Second seek on same page => $again"
    if($again -ne 'time 83'){throw 'Second seek was not verified'}
 }
}finally{
 $browser.Refresh()
 if(!$browser.HasExited){ $null=$browser.CloseMainWindow() }
}
