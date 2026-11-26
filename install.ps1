#!/usr/bin/env pwsh
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue

if (-not $NodeCmd) {
    Write-Error "Node.js (>= 18) is required to run LessonsPlugin. Install from https://nodejs.org/ and re-run."
    exit 1
}

$NodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) {
    Write-Error "Node.js >= 18 is required."
    exit 1
}

& node (Join-Path $ScriptDir "scripts/install.mjs") @args
exit $LASTEXITCODE
