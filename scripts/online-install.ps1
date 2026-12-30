# LessonsPlugin — Online Installer (Windows PowerShell 5.1 & PowerShell 7+)
# Source: https://github.com/rjmolina13/LessonsPlugin/blob/main/scripts/online-install.ps1
# Short URL: https://i.rubyj.xyz/LessonsInstaller.ps1
#
# Usage:
#   Interactive:
#     irm https://i.rubyj.xyz/LessonsInstaller.ps1 | iex
#   With CLI flags:
#     & ([scriptblock]::Create((irm https://i.rubyj.xyz/LessonsInstaller.ps1))) --variant redacted --agent auto --yes
#
# Flow:
#   1. Verify Node.js >= 18.
#   2. Download LessonsPlugin zip archive from GitHub into an isolated temp directory.
#   3. Run scripts/install.mjs from the user's current working directory.
#   4. Always delete the temp directory in a finally block (never closes your shell on irm | iex).

$ErrorActionPreference = "Stop"

$RepoOwner = "rjmolina13"
$RepoName = "LessonsPlugin"
$Ref = if ($env:LESSONS_PLUGIN_REF) { $env:LESSONS_PLUGIN_REF } else { "main" }

if ($Ref -notmatch '^[A-Za-z0-9._/-]+$' -or $Ref -match '\.\.') {
    throw "Invalid LESSONS_PLUGIN_REF value: $Ref"
}

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
    throw "Node.js (>= 18) is required to run LessonsPlugin. Install from https://nodejs.org/ and re-run."
}

$NodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) {
    throw "Node.js >= 18 is required (found $(& node -v))."
}

# Ensure TLS 1.2 is enabled on Windows PowerShell 5.1
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
    # Ignore on platforms where ServicePointManager is managed automatically
}

$ArchiveUrl = if ($env:LESSONS_PLUGIN_ARCHIVE_URL) {
    $env:LESSONS_PLUGIN_ARCHIVE_URL
} else {
    "https://codeload.github.com/$RepoOwner/$RepoName/zip/$Ref"
}

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("lessons-plugin-install-" + [Guid]::NewGuid().ToString("N"))
$ZipPath = Join-Path $TempDir "lessons-plugin.zip"
$ExtractDir = Join-Path $TempDir "src"

try {
    [void](New-Item -ItemType Directory -Path $ExtractDir -Force)

    Write-Host "Downloading LessonsPlugin ($Ref) into temporary directory..."
    if ($PSVersionTable.PSVersion.Major -lt 6) {
        Invoke-WebRequest -Uri $ArchiveUrl -OutFile $ZipPath -UseBasicParsing
    } else {
        Invoke-WebRequest -Uri $ArchiveUrl -OutFile $ZipPath
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $ExtractDir)

    $RepoDirObj = Get-ChildItem -Path $ExtractDir -Directory | Select-Object -First 1
    if (-not $RepoDirObj) {
        throw "Downloaded archive did not contain a repository directory."
    }

    $InstallScript = Join-Path $RepoDirObj.FullName "scripts\install.mjs"
    if (-not (Test-Path -LiteralPath $InstallScript)) {
        throw "Downloaded archive did not contain scripts/install.mjs."
    }

    # Forward explicit scriptblock args (and optional LESSONS_PLUGIN_ARGS env var)
    $ForwardArgs = @()
    if ($args -and $args.Count -gt 0) {
        $ForwardArgs += $args
    } elseif ($env:LESSONS_PLUGIN_ARGS) {
        $ForwardArgs += ($env:LESSONS_PLUGIN_ARGS -split '\s+' | Where-Object { $_ })
    }

    & node $InstallScript @ForwardArgs
    $ExitCode = $LASTEXITCODE
    if ($ExitCode -ne 0) {
        throw "LessonsPlugin installer exited with code $ExitCode."
    }
}
finally {
    if ($TempDir -and (Test-Path -LiteralPath $TempDir)) {
        Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
