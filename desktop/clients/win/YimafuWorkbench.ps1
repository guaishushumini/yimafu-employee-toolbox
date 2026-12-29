param([string]$Url = "https://yg.payymf.com")
$companion = "$($Url.TrimEnd('/'))/companion.html"
$edge = @("$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe", "$env:LocalAppData\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "$env:LocalAppData\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($edge) { Start-Process $edge "--app=$Url"; Start-Process $edge "--app=$companion"; exit }
if (Test-Path $chrome) { Start-Process $chrome "--app=$Url"; Start-Process $chrome "--app=$companion"; exit }
Start-Process $Url
