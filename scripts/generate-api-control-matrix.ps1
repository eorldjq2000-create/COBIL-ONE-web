param(
  [Parameter(Mandatory = $true)] [string]$Root,
  [Parameter(Mandatory = $true)] [string]$Output
)

$apiRoot = Join-Path $Root 'src\app\api'
$routes = Get-ChildItem -Path $apiRoot -Recurse -Filter 'route.ts' -File | Sort-Object FullName
$rows = foreach ($route in $routes) {
  $content = Get-Content -Raw -LiteralPath $route.FullName
  $relative = $route.FullName.Substring($apiRoot.Length).TrimStart('\')
  $url = '/api/' + (($relative -replace '\\route\.ts$', '') -replace '\\', '/')
  $methodMatches = [regex]::Matches($content, 'export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)')
  $methods = @($methodMatches | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique) -join ', '
  if (-not $methods) { $methods = 'Manual review' }

  $auth = if ($content -match '\bverifyUser\(') { 'verifyUser' }
    elseif ($content -match 'verifyFirebaseIdToken|verifySessionCookie') { 'Token/session validation' }
    elseif ($url -match '/public/|/firebase-config|/manifest') { 'Public by design' }
    elseif ($url -match '/cron/') { 'Verify cron secret manually' }
    elseif ($url -match '/webhook') { 'Verify webhook signature manually' }
    else { 'Manual review required' }

  $scope = if ($content -match 'company_code|companyCode') { 'Company tenant marker' }
    elseif ($content -match 'uid|user_id') { 'User scope marker / manual review' }
    else { 'Manual review required' }

  $observability = if ($content -match 'reportError|logAdminAction|logOcrMetric|audit') { 'Structured log/audit marker' }
    elseif ($content -match 'console\.error') { 'Console error marker only' }
    else { 'Manual review required' }

  $risk = if ($url -match '/(portone|payments|billing|finance|scm|approval|hr/payroll|auth|system)/') { 'High' }
    elseif ($url -match '/(inventory|warehouse|production|assets|upload|ocr)/') { 'Medium' }
    else { 'Standard' }

  [PSCustomObject]@{ Path = $url; Methods = $methods; Auth = $auth; Scope = $scope; Risk = $risk; Observability = $observability }
}

$counts = $rows | Group-Object Risk | Sort-Object Name
$lines = [System.Collections.Generic.List[string]]::new()
$lines.Add('# API Control Matrix')
$lines.Add('')
$lines.Add(('**Generated:** {0}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss K')))
$lines.Add(('**Scope:** {0} API routes discovered under `src/app/api`.' -f $rows.Count))
$lines.Add('')
$lines.Add('> This inventory is generated from static code markers. Entries marked for manual review must be validated for authorization, ownership, signature validation, and tenant isolation before a security sign-off.')
$lines.Add('')
$lines.Add('## Risk summary')
$lines.Add('')
$lines.Add('| Risk | Route count |')
$lines.Add('|---|---:|')
foreach ($count in $counts) { $lines.Add(('| ' + $count.Name + ' | ' + $count.Count + ' |')) }
$lines.Add('')
$lines.Add('## Route control inventory')
$lines.Add('')
$lines.Add('| Route | Methods | Authentication marker | Tenant-scope marker | Risk | Observability marker |')
$lines.Add('|---|---|---|---|---|---|')
foreach ($row in $rows) { $lines.Add(('| ' + $row.Path + ' | ' + $row.Methods + ' | ' + $row.Auth + ' | ' + $row.Scope + ' | ' + $row.Risk + ' | ' + $row.Observability + ' |')) }
$lines.Add('')
$lines.Add('## Required manual review for high-risk routes')
$lines.Add('')
$lines.Add('| Control | Required evidence |')
$lines.Add('|---|---|')
$lines.Add('| Authentication | Non-public routes validate a trusted token or session. |')
$lines.Add('| Authorization | Role, company ownership, and resource ownership are verified. |')
$lines.Add('| Money and state transitions | Server recalculates money/state and prevents unsafe replay. |')
$lines.Add('| Auditability | Actor, company, target, result, and request identifier are recorded. |')
$lines.Add('| External input | Webhook signatures, uploads, and proxy targets are allowlisted and validated. |')

$directory = Split-Path -Parent $Output
if (-not (Test-Path $directory)) { New-Item -ItemType Directory -Path $directory -Force | Out-Null }
Set-Content -LiteralPath $Output -Value $lines -Encoding UTF8
Write-Output "API_MATRIX_WRITTEN=$Output"
Write-Output "API_MATRIX_ROUTE_COUNT=$($rows.Count)"
