#Requires -Version 5.1
<#
.SYNOPSIS
    Builds ParkRunCalculator.exe from the Node.js source.

.DESCRIPTION
    Installs npm dependencies under src/ and packages the application as a
    self-contained Windows executable at the project root. Idempotent and
    restores the original working directory on exit.
#>
$ErrorActionPreference = 'Stop'
$OriginalLocation = Get-Location

try {
    $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
    $ProjectRoot = Split-Path -Parent $ScriptDir
    $SrcDir = Join-Path $ProjectRoot 'src'
    $OutputExe = Join-Path $ProjectRoot 'ParkRunCalculator.exe'

    Set-Location $SrcDir

    Write-Host 'Installing dependencies...'
    npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    Write-Host 'Building ParkRunCalculator.exe...'
    npm run build
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    if (-not (Test-Path $OutputExe)) {
        Write-Error "Build completed but executable was not found: $OutputExe"
        exit 1
    }

    Write-Host 'Verifying executable switches...'
    $prevErrorAction = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'

    try {
        & $OutputExe 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 1) {
            Write-Error "Expected exit code 1 for missing arguments, got $LASTEXITCODE"
            exit 1
        }

        & $OutputExe '/invalid' 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 1) {
            Write-Error "Expected exit code 1 for invalid arguments, got $LASTEXITCODE"
            exit 1
        }

        & $OutputExe '/challenges' 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Expected exit code 0 for /challenges, got $LASTEXITCODE"
            exit 1
        }
    }
    finally {
        $ErrorActionPreference = $prevErrorAction
    }

    Write-Host "Built: $OutputExe"
    exit 0
}
finally {
    Set-Location $OriginalLocation
}
