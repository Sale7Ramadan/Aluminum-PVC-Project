# الهدف: اختبار حفظ مسودات V2 وعزلها عن القطع والأسعار على PostgreSQL.
# Purpose: Check V2 draft persistence and its isolation from priced project items.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [uri] $BaseUri,
    [Parameter(Mandatory)] [pscredential] $Owner,
    [Parameter(Mandatory)] [long] $ProjectId,
    [Parameter(Mandatory)] [long] $OtherProjectId,
    [Parameter(Mandatory)] [long] $ItemId,
    [switch] $SkipCertificateCheck
)

$ErrorActionPreference = 'Stop'
if (-not $BaseUri.IsLoopback -or $BaseUri.Scheme -ne 'https' -or $ProjectId -eq $OtherProjectId) {
    throw 'Use an isolated local HTTPS instance with two different projects and a fixture item.'
}

$root = $BaseUri.AbsoluteUri.TrimEnd('/')
$projectPath = "/api/projects/$ProjectId"
$draftsPath = "$projectPath/drawing-drafts"
$draftId = [guid]::NewGuid().ToString('N')
$draftPath = "$draftsPath/$draftId"
$fixture = Join-Path $PSScriptRoot '../fixtures/drawing-engine/v2-partial-divider.json'
$design = (Get-Content -LiteralPath $fixture -Raw | ConvertFrom-Json -AsHashtable).design
$session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()

function Send-Request($method, $path, $body = $null, [switch] $WithoutCsrf) {
    $arguments = @{
        Method = $method
        Uri = "$root$path"
        WebSession = $session
        SkipCertificateCheck = $SkipCertificateCheck
        SkipHttpErrorCheck = $true
        TimeoutSec = 10
    }
    if ($method -ne 'GET' -and -not $WithoutCsrf) {
        $cookie = $session.Cookies.GetCookies($BaseUri)['__Host-XSRF-TOKEN']
        $arguments.Headers = @{ 'X-XSRF-TOKEN' = $cookie.Value }
    }
    if ($null -ne $body) {
        $arguments.ContentType = 'application/json'
        $arguments.Body = ConvertTo-Json -InputObject $body -Depth 100 -Compress
    }
    return Invoke-WebRequest @arguments
}

function Assert-Status($response, $status, $scenario) {
    if ([int]$response.StatusCode -ne $status) {
        throw "$scenario returned $($response.StatusCode), expected $status."
    }
}

function Read-Json($response) {
    $content = if ($response.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($response.Content) } else { $response.Content }
    return ConvertFrom-Json -InputObject $content -AsHashtable
}

Assert-Status (Send-Request GET $draftsPath) 401 'anonymous list'
Assert-Status (Send-Request GET '/api/auth/csrf') 204 'login token'
$credentials = @{ username = $Owner.UserName; password = $Owner.GetNetworkCredential().Password }
Assert-Status (Send-Request POST '/api/auth/login' $credentials) 204 'login'
Assert-Status (Send-Request GET '/api/auth/session') 204 'session token'
$before = Send-Request GET $projectPath
Assert-Status $before 200 'initial project'
$null = Read-Json $before
$create = @{ draftId = $draftId; itemId = $ItemId; design = $design }

Assert-Status (Send-Request POST $draftsPath $create -WithoutCsrf) 400 'write without CSRF'
Assert-Status (Send-Request POST "/api/projects/$OtherProjectId/drawing-drafts" $create) 404 'item from a different project'
Assert-Status (Send-Request POST $draftsPath @{ draftId = $draftId; design = @{ verticalDividers = @() } }) 400 'V1 input'
$invalid = $design | ConvertTo-Json -Depth 100 | ConvertFrom-Json -AsHashtable
$invalid.extent.widthTicks = 0
Assert-Status (Send-Request POST $draftsPath @{ draftId = $draftId; design = $invalid }) 400 'invalid geometry'

$creation = Send-Request POST $draftsPath $create
Assert-Status $creation 201 'create'
$created = Read-Json $creation
if ($created.revision -ne 1 -or $created.itemId -ne $ItemId -or $created.design.schemaVersion -ne 2) {
    throw 'The saved revision, project item, or design was incorrect.'
}
Assert-Status (Send-Request POST $draftsPath $create) 409 'duplicate create'
Assert-Status (Send-Request GET "/api/projects/$OtherProjectId/drawing-drafts/$draftId") 404 'draft from a different project'

$listed = Read-Json (Send-Request GET $draftsPath)
$summary = $listed | Where-Object draftId -eq $draftId
if (-not $summary -or $summary.Contains('design')) { throw 'The listing did not return draft metadata only.' }
$read = Read-Json (Send-Request GET $draftPath)
if ($read.design.root.id -ne $design.root.id -or $read.design.root.children.Count -ne $design.root.children.Count -or
    $read.design.extent.widthTicks -ne $design.extent.widthTicks) {
    throw 'The V2 document did not round trip through PostgreSQL.'
}

$design.extent.widthTicks += 1000000
$design.root.children[1].children[1].assembly.panels[1].endTicks += 1000000
$update = Send-Request PUT $draftPath @{ revision = 1; design = $design }
Assert-Status $update 200 'update'
if ((Read-Json $update).revision -ne 2) { throw 'The update did not advance the revision.' }
Assert-Status (Send-Request PUT $draftPath @{ revision = 1; design = $design }) 409 'stale update'
Assert-Status (Send-Request DELETE "${draftPath}?revision=1") 409 'stale deletion'
$latest = Read-Json (Send-Request GET $draftPath)
if ($latest.revision -ne 2 -or $latest.design.extent.widthTicks -ne $design.extent.widthTicks) {
    throw 'A stale request changed the latest draft.'
}
Assert-Status (Send-Request DELETE "${draftPath}?revision=2") 204 'delete'
Assert-Status (Send-Request GET $draftPath) 404 'read after delete'

$after = Send-Request GET $projectPath
Assert-Status $after 200 'project after draft operations'
if ((ConvertTo-Json (Read-Json $before) -Depth 100 -Compress) -cne (ConvertTo-Json (Read-Json $after) -Depth 100 -Compress)) {
    throw 'Draft changes altered the official project details or prices.'
}

'PASS V2 draft create, scoped list/read, validation, revision conflict, delete and unchanged project pricing'
