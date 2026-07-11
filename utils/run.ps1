#Requires -Version 5.1
<#
.SYNOPSIS
    Installs dependencies, builds, and runs ParkRunCalculator.

.DESCRIPTION
    Idempotent script that installs npm dependencies under src/, then runs
    the console application, passing through any supplied arguments.
    Restores the original working directory on exit.
#>
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$AppArgs
)

$ErrorActionPreference = 'Stop'
$OriginalLocation = Get-Location

try {
    $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
    $ProjectRoot = Split-Path -Parent $ScriptDir
    $SrcDir = Join-Path $ProjectRoot 'src'

    Set-Location $SrcDir

    Write-Host 'Installing dependencies...'
    npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    Write-Host 'Running ParkRunCalculator...'
    & node index.js @AppArgs
    exit $LASTEXITCODE
}
finally {
    Set-Location $OriginalLocation
}
