# ERZ market recorder: Windows'ga kirganda avtomatik, oynasiz, administrator huquqi bilan
# ishga tushadigan Task Scheduler vazifasi.
#
#   O'rnatish:      powershell -ExecutionPolicy Bypass -File install-autostart.ps1
#   Olib tashlash:  powershell -ExecutionPolicy Bypass -File install-autostart.ps1 -Uninstall
#
# Administrator PowerShell'da ishga tushiring (raw socket uchun vazifa "eng yuqori huquq" bilan
# yaratiladi). Log: data\logs\recorder.log

param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$TaskName = 'ERZ Market Recorder'
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path

$principalCheck = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principalCheck.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error 'Administrator PowerShell kerak.'
}

if ($Uninstall) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Output "Vazifa olib tashlandi: $TaskName"
    } else {
        Write-Output "Vazifa topilmadi: $TaskName"
    }
    return
}

$python = (Get-Command python.exe).Source
$pythonw = Join-Path (Split-Path -Parent $python) 'pythonw.exe'
if (-not (Test-Path $pythonw)) {
    Write-Error "pythonw.exe topilmadi: $pythonw"
}
$service = Join-Path $Dir 'recorder-service.pyw'
$user = "$env:USERDOMAIN\$env:USERNAME"

$action = New-ScheduledTaskAction -Execute $pythonw -Argument ('"' + $service + '"') -WorkingDirectory $Dir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Force `
    -Description 'ERZ o''yin trafigidan market narxlari, omborlar, xarita va botlar yo''lini yozib, erz-online.uz ga yuboradi (recorder-service.pyw).' | Out-Null

Write-Output "Vazifa yaratildi: $TaskName"
Write-Output "  dastur: $pythonw"
Write-Output "  skript: $service"
Write-Output "  log:    $(Join-Path $Dir 'data\logs\recorder.log')"
