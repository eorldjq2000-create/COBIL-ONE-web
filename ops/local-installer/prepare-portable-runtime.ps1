[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$RepoRoot,
    [Parameter(Mandatory = $true)][string]$StageDir,
    [string]$PgVersion = '16.10-1',
    [string]$Wv2Version = '1.0.3537.50',
    [string]$LlamaTag = 'b12701'
)

$ErrorActionPreference = 'Stop'

$NodeSrc = (Get-Command node -ErrorAction Stop).Source
$StageNodeDir = Join-Path $StageDir 'runtime\node'
New-Item -ItemType Directory -Path $StageNodeDir -Force | Out-Null
Copy-Item -LiteralPath $NodeSrc -Destination (Join-Path $StageNodeDir 'node.exe') -Force
Write-Host "[COBIL-ONE] Bundled Node.js staged from $NodeSrc"

$CacheRoot = Join-Path $RepoRoot "dist\runtime-cache\pgsql-$PgVersion"
$CachedPgsql = Join-Path $CacheRoot 'pgsql'
if (-not (Test-Path (Join-Path $CachedPgsql 'bin\postgres.exe'))) {
    New-Item -ItemType Directory -Path $CacheRoot -Force | Out-Null
    $ZipPath = Join-Path $RepoRoot "dist\runtime-cache\postgresql-$PgVersion-windows-x64-binaries.zip"
    if (-not (Test-Path $ZipPath)) {
        $Url = "https://get.enterprisedb.com/postgresql/postgresql-$PgVersion-windows-x64-binaries.zip"
        Write-Host "[COBIL-ONE] Downloading official PostgreSQL $PgVersion binaries..."
        & curl.exe -4 -fL --retry 3 -o $ZipPath $Url
        if ($LASTEXITCODE -ne 0) { throw "Failed to download PostgreSQL binaries from $Url" }
    }
    Write-Host "[COBIL-ONE] Extracting PostgreSQL $PgVersion binaries..."
    & tar.exe -xf $ZipPath -C $CacheRoot
    if ($LASTEXITCODE -ne 0) { throw "Failed to extract PostgreSQL archive $ZipPath" }
    foreach ($trim in @('doc', 'pgAdmin 4', 'StackBuilder', 'symbols', 'include')) {
        $p = Join-Path $CachedPgsql $trim
        if (Test-Path $p) { Remove-Item -LiteralPath $p -Recurse -Force }
    }
}

$StagePgsqlDir = Join-Path $StageDir 'runtime\pgsql'
New-Item -ItemType Directory -Path $StagePgsqlDir -Force | Out-Null
foreach ($sub in @('bin', 'lib', 'share')) {
    $src = Join-Path $CachedPgsql $sub
    if (-not (Test-Path $src)) { throw "Missing PostgreSQL runtime folder: $src" }
    Copy-Item -LiteralPath $src -Destination (Join-Path $StagePgsqlDir $sub) -Recurse -Force
}
Write-Host "[COBIL-ONE] Bundled PostgreSQL $PgVersion staged into $StagePgsqlDir"

$Wv2Cache = Join-Path $RepoRoot "dist\runtime-cache\webview2-$Wv2Version"
$Wv2LibSub = if (Test-Path (Join-Path $Wv2Cache 'lib\net462\Microsoft.Web.WebView2.WinForms.dll')) { 'lib\net462' } else { 'lib\net45' }
$Wv2LoaderSrc = Join-Path $Wv2Cache 'runtimes\win-x64\native\WebView2Loader.dll'
if (-not (Test-Path $Wv2LoaderSrc) -or -not (Test-Path (Join-Path $Wv2Cache "$Wv2LibSub\Microsoft.Web.WebView2.WinForms.dll"))) {
    New-Item -ItemType Directory -Path $Wv2Cache -Force | Out-Null
    $Nupkg = Join-Path $RepoRoot "dist\runtime-cache\microsoft.web.webview2.$Wv2Version.nupkg"
    if (-not (Test-Path $Nupkg)) {
        $Wv2Url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$Wv2Version/microsoft.web.webview2.$Wv2Version.nupkg"
        Write-Host "[COBIL-ONE] Downloading Microsoft.Web.WebView2 $Wv2Version..."
        & curl.exe -4 -fL --retry 3 -o $Nupkg $Wv2Url
        if ($LASTEXITCODE -ne 0) { throw "Failed to download WebView2 package from $Wv2Url" }
    }
    Write-Host "[COBIL-ONE] Extracting Microsoft.Web.WebView2 $Wv2Version..."
    & tar.exe -xf $Nupkg -C $Wv2Cache
    if ($LASTEXITCODE -ne 0) { throw "Failed to extract WebView2 package $Nupkg" }
    $Wv2LibSub = if (Test-Path (Join-Path $Wv2Cache 'lib\net462\Microsoft.Web.WebView2.WinForms.dll')) { 'lib\net462' } else { 'lib\net45' }
}

$StageWvCore = Join-Path $StageDir 'Microsoft.Web.WebView2.Core.dll'
$StageWvWinForms = Join-Path $StageDir 'Microsoft.Web.WebView2.WinForms.dll'
$StageWvLoader = Join-Path $StageDir 'WebView2Loader.dll'
Copy-Item -LiteralPath (Join-Path $Wv2Cache "$Wv2LibSub\Microsoft.Web.WebView2.Core.dll") -Destination $StageWvCore -Force
Copy-Item -LiteralPath (Join-Path $Wv2Cache "$Wv2LibSub\Microsoft.Web.WebView2.WinForms.dll") -Destination $StageWvWinForms -Force
Copy-Item -LiteralPath $Wv2LoaderSrc -Destination $StageWvLoader -Force
Write-Host "[COBIL-ONE] Staged WebView2 $Wv2Version DLLs into $StageDir"

$LlamaCache = Join-Path $RepoRoot "dist\runtime-cache\llama-$LlamaTag"
if (-not (Test-Path (Join-Path $LlamaCache 'llama-server.exe'))) {
    New-Item -ItemType Directory -Path $LlamaCache -Force | Out-Null
    $LlamaZip = Join-Path $RepoRoot "dist\runtime-cache\llama-$LlamaTag-bin-win-cpu-x64.zip"
    if (-not (Test-Path $LlamaZip)) {
        $LlamaUrl = "https://github.com/ggml-org/llama.cpp/releases/download/$LlamaTag/llama-$LlamaTag-bin-win-cpu-x64.zip"
        Write-Host "[COBIL-ONE] Downloading llama.cpp $LlamaTag Windows x64 runtime..."
        & curl.exe -4 -fL --retry 3 -o $LlamaZip $LlamaUrl
        if ($LASTEXITCODE -ne 0) { throw "Failed to download llama.cpp runtime from $LlamaUrl" }
    }
    Write-Host "[COBIL-ONE] Extracting llama.cpp $LlamaTag..."
    & tar.exe -xf $LlamaZip -C $LlamaCache
    if ($LASTEXITCODE -ne 0) { throw "Failed to extract llama.cpp archive $LlamaZip" }
}
$StageLlamaDir = Join-Path $StageDir 'runtime\llama'
New-Item -ItemType Directory -Path $StageLlamaDir -Force | Out-Null
$LlamaBin = (Get-ChildItem -LiteralPath $LlamaCache -Recurse -Filter 'llama-server.exe' | Select-Object -First 1).DirectoryName
if (-not $LlamaBin) { throw "llama-server.exe not found in $LlamaCache" }
Copy-Item -LiteralPath (Join-Path $LlamaBin 'llama-server.exe') -Destination $StageLlamaDir -Force
Get-ChildItem -LiteralPath $LlamaBin -Filter '*.dll' | Copy-Item -Destination $StageLlamaDir -Force
Write-Host "[COBIL-ONE] Staged llama-server.exe ($LlamaTag) into $StageLlamaDir"

$CscPath = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $CscPath)) { throw "C# compiler not found at $CscPath" }
$CsSrc = Join-Path $PSScriptRoot 'CobilOneLauncher.cs'
$TraySrc = Join-Path $PSScriptRoot 'CobilOneTray.cs'
$OutExe = Join-Path $StageDir 'COBIL-ONE.exe'
$IcoPath = Join-Path $PSScriptRoot 'cobil-one.ico'
& $CscPath /nologo /target:winexe /platform:x64 /optimize+ "/win32icon:$IcoPath" /r:System.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$StageWvCore" "/r:$StageWvWinForms" "/out:$OutExe" $CsSrc $TraySrc
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $OutExe)) { throw "Failed to compile COBIL-ONE.exe" }
Write-Host "[COBIL-ONE] Compiled native GUI launcher: $OutExe"
$global:LASTEXITCODE = 0
