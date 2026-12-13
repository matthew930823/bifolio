param(
  [string]$TargetDir = (Split-Path -Parent $PSScriptRoot)
)

$projectRoot = Split-Path -Parent $PSScriptRoot
$batPath = Join-Path $projectRoot "Start-Bifolio.bat"
$shortcutPath = Join-Path $TargetDir "開啟 Bifolio 論文閱讀器.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $batPath
$shortcut.WorkingDirectory = $projectRoot
$shortcut.Description = "一鍵啟動 Bifolio 原排版雙語學術論文閱讀器"
$shortcut.IconLocation = "$env:SystemRoot\System32\shell32.dll,171"
$shortcut.Save()

Write-Output "Created shortcut: $shortcutPath"
