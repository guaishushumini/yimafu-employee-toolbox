param([string]$Url = "https://yg.payymf.com")
$edge = @("$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
if ($edge) { Start-Process $edge "--app=$Url"; exit }
if (Test-Path $chrome) { Start-Process $chrome "--app=$Url"; exit }
Start-Process $Url
