# الهدف: تشغيل خادم تطوير Angular بشهادة localhost الموثوقة وفتح المتصفح.
# Purpose: Start Angular's development server with the trusted localhost certificate and open the browser.

$ErrorActionPreference = 'Stop'
dotnet dev-certs https --check --trust --quiet
if ($LASTEXITCODE -ne 0) {
    throw 'وثّق شهادة التطوير أولاً بالأمر dotnet dev-certs https --trust'
}

$certificateDirectory = Join-Path $env:LOCALAPPDATA 'WorkshopDevelopmentHttps'
$certificate = Join-Path $certificateDirectory 'localhost.pem'
$privateKey = Join-Path $certificateDirectory 'localhost.key'
[IO.Directory]::CreateDirectory($certificateDirectory) | Out-Null
dotnet dev-certs https --export-path $certificate --format PEM --no-password --quiet
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Push-Location -LiteralPath $PSScriptRoot
try {
    $cli = './node_modules/@angular/cli/bin/ng.js'
    if (-not (Test-Path -LiteralPath $cli)) {
        npm ci
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    node $cli serve --ssl --ssl-cert $certificate --ssl-key $privateKey --open
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
