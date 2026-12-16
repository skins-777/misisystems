# Local website fixture only. Uses its own Chrome profile.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node --input-type=module -e "import {buildAsk} from './src/ask-windows.mjs'; await buildAsk({fixture:true})"
if($LASTEXITCODE){throw 'Build failed'}
$helper=(Resolve-Path 'out/MisoVoice-test.exe').Path
$profile=Join-Path (Resolve-Path out) 'chrome-website-fixture'
$chrome=Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
$before=(& $helper chrome before).Trim().Split(' ')
$url=([uri](Resolve-Path 'test/website.html').Path).AbsoluteUri + '#shop'
$browser=Start-Process -FilePath $chrome -WindowStyle Hidden -ArgumentList @("--user-data-dir=""$profile""",'--no-first-run','--no-default-browser-check','--disable-sync','--mute-audio','--new-window','--start-maximized',$url) -PassThru
function Invoke-Action([string]$action,[string]$value='', [string]$key=''){
  $browser.Refresh()
  if($browser.HasExited -or $browser.MainWindowHandle -ne $handle){throw 'Fixture window lost'}
  $result=if($key){$value | & $helper desktop $action $handle $key}else{$value | & $helper desktop $action $handle}
  if($LASTEXITCODE){throw "Helper failed $action"}
  return "$result".Trim()
}
function Wait-Page([string]$name){
  for($i=0;$i -lt 40;$i++){
    $browser.Refresh()
    if($browser.MainWindowTitle -like "Miso website fixture $name*"){return}
    Start-Sleep -Milliseconds 150
  }
  throw "Fixture did not reach $name"
}
function Click-Label([string]$label,[string]$page){
  $found=Invoke-Action locate $label
  if($found -notlike 'found *'){throw "Cannot locate '$label': $found"}
  $key=$found.Split(' ')[1]
  $changed=Invoke-Action confirm $label 'wrong-key'
  if($changed -ne 'changed'){throw "Changed key accepted for '$label': $changed"}
  $clicked=Invoke-Action confirm $label $key
  if($clicked -ne 'clicked'){throw "Failed to activate '$label': $clicked"}
  Wait-Page $page
  Write-Output "Confirmed $label -> $page"
}
function Read-Page([string]$expected){
  $result=Invoke-Action read
  if($result -notlike 'page *' -or $result -notlike "*$expected*"){throw "Page text missing '$expected': $result"}
  Write-Output "Read $expected"
}
try{
  $null=& $helper chrome present @before
  for($i=0;$i -lt 65;$i++){
    Start-Sleep -Milliseconds 450
    $browser.Refresh()
    $handle=$browser.MainWindowHandle
    if($handle -and $browser.MainWindowTitle -like 'Miso website fixture*' -and (& $helper identity).Split('_')[0] -eq "$handle"){break}
  }
  if(!$handle -or $browser.MainWindowTitle -notlike 'Miso website fixture*'){throw 'Fixture did not launch'}
  Wait-Page shop
  Read-Page 'Shop catalog'
  $duplicate=Invoke-Action locate 'More info'
  if($duplicate -ne 'ambiguous'){throw "Duplicate controls were not ambiguous: $duplicate"}
  Click-Label 'View pricing' pricing
  Read-Page 'Pricing opened.'
  Click-Label Documentation docs
  Read-Page 'Documentation guide'
  Click-Label 'Open the app' app
  Read-Page 'Workspace dashboard'
  Click-Label 'Enable notifications' enabled
  Read-Page 'Notifications enabled.'
  Write-Output 'Verified three local pages, unique controls, ambiguity, changed target and visible text'
}finally{
  $browser.Refresh()
  if(!$browser.HasExited){$null=$browser.CloseMainWindow()}
}
