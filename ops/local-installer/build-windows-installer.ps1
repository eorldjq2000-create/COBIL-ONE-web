[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$RequireIscc,
    [switch]$CopyToDesktop,
    [switch]$ProductionOnlineLicenseCheck
)

$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$StageDir = Join-Path $RepoRoot 'dist\local-installer-stage'
$InstallerOutDir = Join-Path $RepoRoot 'dist\installer'
$ManualDir = Join-Path $RepoRoot 'docs\manual'
$ManualScript = Join-Path $ManualDir 'generate-customer-manual.mjs'
$ObfuscateScript = Join-Path $PSScriptRoot 'obfuscate-stage.mjs'
$IssPath = Join-Path $PSScriptRoot 'cobil-one.iss'
$Utf8Bom = New-Object System.Text.UTF8Encoding($true)

function Copy-TextWithUtf8Bom([string]$SourcePath, [string]$DestPath) {
    $parent = Split-Path -Parent $DestPath
    if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    $content = [System.IO.File]::ReadAllText($SourcePath, [System.Text.Encoding]::UTF8)
    [System.IO.File]::WriteAllText($DestPath, $content, $Utf8Bom)
}

Push-Location $RepoRoot
try {
    $ManualItem = Get-ChildItem -LiteralPath $ManualDir -Filter 'COBIL-ONE_*.pdf' -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $ManualItem) {
        Write-Host '[COBIL-ONE] Generating customer manual PDF...'
        & node $ManualScript
        if ($LASTEXITCODE -ne 0) { throw "Failed to generate customer manual PDF (exit $LASTEXITCODE)" }
        $ManualItem = Get-ChildItem -LiteralPath $ManualDir -Filter 'COBIL-ONE_*.pdf' | Select-Object -First 1
    }
    if (-not $ManualItem) { throw "Manual PDF not found in $ManualDir" }

    if (-not $SkipBuild) {
        Write-Host '[COBIL-ONE] Building standalone Next.js bundle (COBIL_LOCAL_BUILD=true)...'
        $env:COBIL_LOCAL_BUILD = 'true'
        $env:NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true'
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "npm.cmd run build failed with exit code $LASTEXITCODE" }
    }

    $StandaloneDir = Join-Path $RepoRoot '.next\standalone'
    $StaticDir = Join-Path $RepoRoot '.next\static'
    $PublicDir = Join-Path $RepoRoot 'public'
    $MigrationsDir = Join-Path $RepoRoot 'db\migrations'
    if (-not (Test-Path (Join-Path $StandaloneDir 'server.js'))) {
        throw "Standalone build not found at $StandaloneDir\server.js. Run without -SkipBuild."
    }

    Write-Host "[COBIL-ONE] Staging installer payload into $StageDir ..."
    if (Test-Path $StageDir) { Remove-Item -LiteralPath $StageDir -Recurse -Force }

    $StageApp = Join-Path $StageDir 'app'
    $StageMigrations = Join-Path $StageDir 'db\migrations'
    $StageOps = Join-Path $StageDir 'ops\local-installer'
    $StageLegal = Join-Path $StageOps 'legal'
    $StageDocs = Join-Path $StageDir 'docs'
    New-Item -ItemType Directory -Path $StageApp, $StageMigrations, $StageOps, $StageLegal, $StageDocs -Force | Out-Null

    $RuntimeEntries = @('server.js', 'package.json', '.next', 'node_modules')
    foreach ($entry in $RuntimeEntries) {
        $srcEntry = Join-Path $StandaloneDir $entry
        if (-not (Test-Path $srcEntry)) { throw "Required Next.js standalone runtime entry missing: $srcEntry" }
        Copy-Item -Path $srcEntry -Destination (Join-Path $StageApp $entry) -Recurse -Force
    }

    $StageAppStatic = Join-Path $StageApp '.next\static'
    $StageAppPublic = Join-Path $StageApp 'public'
    New-Item -ItemType Directory -Path $StageAppStatic, $StageAppPublic -Force | Out-Null
    if (Test-Path $StaticDir) { Copy-Item -Path (Join-Path $StaticDir '*') -Destination $StageAppStatic -Recurse -Force }
    if (Test-Path $PublicDir) { Copy-Item -Path (Join-Path $PublicDir '*') -Destination $StageAppPublic -Recurse -Force }

    $StrippedFiles = @(Get-ChildItem -Path $StageApp -Recurse -File -Include '*.map', '*.d.ts' -ErrorAction SilentlyContinue)
    foreach ($f in $StrippedFiles) { Remove-Item -LiteralPath $f.FullName -Force }
    $RemainingMaps = @(Get-ChildItem -Path $StageApp -Recurse -File -Filter '*.map' -ErrorAction SilentlyContinue)
    if ($RemainingMaps.Count -ne 0) { throw "Source maps still remain in staged app ($($RemainingMaps.Count))" }
    Write-Host "[COBIL-ONE] Stripped $($StrippedFiles.Count) .map/.d.ts files (remaining .map: 0)"

    if (Test-Path $MigrationsDir) { Copy-Item -Path (Join-Path $MigrationsDir '*.sql') -Destination $StageMigrations -Force }

    foreach ($fileName in @('envBootstrap.mjs', 'pgRuntime.mjs', 'launcher.mjs', 'updater.mjs', '.env.local-template', 'cobil-one.ico', 'wizard-small.bmp')) {
        Copy-Item -Path (Join-Path $PSScriptRoot $fileName) -Destination (Join-Path $StageOps $fileName) -Force
    }
    Copy-TextWithUtf8Bom -SourcePath (Join-Path $PSScriptRoot 'ChineseSimplified.isl') -DestPath (Join-Path $StageOps 'ChineseSimplified.isl')
    foreach ($legalFile in (Get-ChildItem -Path (Join-Path $PSScriptRoot 'legal') -Filter '*.txt')) {
        Copy-TextWithUtf8Bom -SourcePath $legalFile.FullName -DestPath (Join-Path $StageLegal $legalFile.Name)
    }

    Write-Host '[COBIL-ONE] Preparing embedded PostgreSQL 16 + Node.js runtime...'
    & (Join-Path $PSScriptRoot 'prepare-portable-runtime.ps1') -RepoRoot $RepoRoot -StageDir $StageDir
    if ($LASTEXITCODE -ne 0) { throw "prepare-portable-runtime.ps1 failed with exit code $LASTEXITCODE" }

    Write-Host '[COBIL-ONE] Obfuscating staged runtime launchers and applying anti-RE notice...'
    & node $ObfuscateScript "--stage-dir=$StageDir"
    if ($LASTEXITCODE -ne 0) { throw "obfuscate-stage.mjs failed with exit code $LASTEXITCODE" }

    $StagedIssPath = Join-Path $StageDir 'cobil-one.staged.iss'
    Copy-TextWithUtf8Bom -SourcePath $IssPath -DestPath $StagedIssPath
    Copy-TextWithUtf8Bom -SourcePath (Join-Path $PSScriptRoot 'installer-messages.iss') -DestPath (Join-Path $StageDir 'installer-messages.iss')
    Copy-TextWithUtf8Bom -SourcePath (Join-Path $PSScriptRoot 'wizard-code.iss') -DestPath (Join-Path $StageDir 'wizard-code.iss')
    Copy-TextWithUtf8Bom -SourcePath (Join-Path $PSScriptRoot 'wizard-license.iss') -DestPath (Join-Path $StageDir 'wizard-license.iss')
    Copy-TextWithUtf8Bom -SourcePath (Join-Path $PSScriptRoot 'wizard-dir.iss') -DestPath (Join-Path $StageDir 'wizard-dir.iss')
    $StageManualPdf = Join-Path $StageDocs $ManualItem.Name
    Copy-Item -LiteralPath $ManualItem.FullName -Destination $StageManualPdf -Force
    if (-not (Test-Path -LiteralPath $StageManualPdf)) { throw "Failed to stage manual PDF: $StageManualPdf" }

    New-Item -ItemType Directory -Path $InstallerOutDir -Force | Out-Null
    $GuideItem = Get-ChildItem -LiteralPath $ManualDir -Filter 'COBIL-ONE_*.html' | Select-Object -First 1
    if (-not $GuideItem) { throw "Install guide HTML not found in $ManualDir" }
    Copy-Item -LiteralPath $GuideItem.FullName -Destination (Join-Path $InstallerOutDir $GuideItem.Name) -Force
    $IsccPath = @(
        (Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
        'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
        'C:\Program Files\Inno Setup 6\ISCC.exe',
        (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

    if (-not $IsccPath) {
        Write-Warning '[COBIL-ONE] Inno Setup 6 (ISCC.exe) is not installed on this machine.'
        if ($RequireIscc) { exit 1 }
        exit 0
    }

    $OnlineFlag = if ($ProductionOnlineLicenseCheck) { 1 } else { 0 }
    Write-Host "[COBIL-ONE] Compiling installer with $IsccPath (RequireOnlineLicenseCheck=$OnlineFlag)..."
    & $IsccPath "/DStageDir=$StageDir" "/DOutputDir=$InstallerOutDir" "/DRequireOnlineLicenseCheck=$OnlineFlag" $StagedIssPath
    if ($LASTEXITCODE -ne 0) { throw "ISCC.exe failed with exit code $LASTEXITCODE" }

    $BuiltExe = Join-Path $InstallerOutDir 'COBIL-ONE-Setup-v1.0.0.exe'
    if (-not (Test-Path $BuiltExe)) { throw "Expected installer executable not found at $BuiltExe" }
    $ExeInfo = Get-Item -LiteralPath $BuiltExe
    Write-Host "[COBIL-ONE] Installer created: $($ExeInfo.FullName) ($($ExeInfo.Length) bytes)"

    if ($CopyToDesktop) {
        $DesktopDir = [Environment]::GetFolderPath('Desktop')
        if (-not $DesktopDir) { throw 'Unable to resolve Windows Desktop folder path.' }
        $StaleDesktopExe = Join-Path $DesktopDir 'COBIL-ONE-Setup-v1.0.0.exe'
        if (Test-Path -LiteralPath $StaleDesktopExe) { Remove-Item -LiteralPath $StaleDesktopExe -Force }
        $KorBrand = [string]::new([char[]]@(0xCF54, 0xBE4C, 0xC6D0))
        $KorSetup = [string]::new([char[]]@(0xC124, 0xCE58))
        $DesktopExe = Join-Path $DesktopDir "${KorBrand}(COBIL-ONE)_${KorSetup}_v1.0.0.exe"
        Copy-Item -LiteralPath $BuiltExe -Destination $DesktopExe -Force
        try {
            $ie4u = Join-Path $env:SystemRoot 'System32\ie4uinit.exe'
            if (Test-Path -LiteralPath $ie4u) { & $ie4u -show }
            Add-Type -Namespace Win32 -Name ShellRefresh -MemberDefinition '[System.Runtime.InteropServices.DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);' -ErrorAction SilentlyContinue | Out-Null
            [Win32.ShellRefresh]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)
        } catch {
            Write-Verbose 'Shell icon refresh skipped.'
        }
        $DesktopInfo = Get-Item -LiteralPath $DesktopExe
        Write-Host "[COBIL-ONE] Copied to Desktop: $($DesktopInfo.FullName) ($($DesktopInfo.Length) bytes)"
    }
}
finally {
    Pop-Location
}
