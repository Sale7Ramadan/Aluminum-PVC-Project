# الهدف: بناء الواجهة وتشغيل تطبيق الورشة محلياً وفتح عنوان HTTPS.
# Purpose: Build the frontend and launch the workshop over local HTTPS.

$ErrorActionPreference = 'Stop'
$frontend = Join-Path $PSScriptRoot 'frontend'
Push-Location -LiteralPath $frontend
try {
    if (-not (Test-Path -LiteralPath './node_modules/@angular/cli/bin/ng.js')) {
        npm ci
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

$apiProject = Join-Path $PSScriptRoot 'backend/Workshop.Api'
dotnet watch --project $apiProject --launch-profile Workshop.Web run
exit $LASTEXITCODE
