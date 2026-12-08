# الهدف: فحص عقد أخطاء API والتنقل المباشر في Angular على نسخة اختبار معزولة.
# Purpose: Check API errors and Angular deep links against an isolated test instance.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [uri] $BaseUri,
    [Parameter(Mandatory)] [long] $LinkedCustomerId,
    [Parameter(Mandatory)] [long] $ProjectId,
    [Parameter(Mandatory)] [long] $InvalidItemId,
    [Parameter(Mandatory)] [pscredential] $Owner,
    [switch] $SkipCertificateCheck
)

$ErrorActionPreference = 'Stop'
if (-not $BaseUri.IsLoopback -or $BaseUri.Scheme -ne 'https') {
    throw 'Run this check against an isolated local HTTPS API.'
}
$root = $BaseUri.AbsoluteUri.TrimEnd('/')
$projectPath = "/api/projects/$ProjectId"
$invalidItemPath = "$projectPath/items/$InvalidItemId"
$linkedCustomerPath = "/api/customers/$LinkedCustomerId"
$session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()

# The test database must contain a linked customer and a saved item with invalid layout data.
function Send-Request($method, $path, $accept = 'application/json', $body = $null, [switch] $OmitToken) {
    $request = @{
        Method = $method
        Uri = "$root$path"
        Headers = @{ Accept = $accept }
        SkipHttpErrorCheck = $true
        SkipCertificateCheck = $SkipCertificateCheck
        WebSession = $session
        TimeoutSec = 10
    }
    if ($method -in 'POST', 'PATCH', 'PUT', 'DELETE' -and -not $OmitToken) {
        $token = $session.Cookies.GetCookies($BaseUri)['__Host-XSRF-TOKEN']
        if ($token) { $request.Headers['X-XSRF-TOKEN'] = $token.Value }
    }

    if ($null -ne $body) {
        $request.ContentType = 'application/json'
        $request.Body = if ($body -is [string]) { $body } else { ConvertTo-Json -InputObject $body -Compress }
    }

    return Invoke-WebRequest @request
}

function Read-ResponseText($response) {
    if ($response.Content -is [byte[]]) {
        return [Text.Encoding]::UTF8.GetString($response.Content)
    }

    return [string]$response.Content
}

function Assert-Problem($response, $status, $scenario) {
    if ([int]$response.StatusCode -ne $status -or ($response.Headers['Content-Type'] -join '') -notlike 'application/problem+json*') {
        throw "$scenario did not return HTTP $status with ProblemDetails."
    }

    $text = Read-ResponseText $response
    if ($text -match 'System\.String|BytePositionInLine|LineNumber|Stored item geometry is missing|StackTrace|PostgresException') {
        throw "$scenario returned a technical error message."
    }

    $problem = $text | ConvertFrom-Json -AsHashtable
    if ($problem.status -ne $status -or -not $problem.traceId -or -not $problem.type -or -not $problem.title) {
        throw "$scenario did not preserve the ProblemDetails fields."
    }

    return $problem
}

foreach ($path in @('/api/customers', '/api/materials', '/api/projects', '/api/auth/session')) {
    $guest = Send-Request GET $path 'text/html'
    $null = Assert-Problem $guest 401 "anonymous $path"
    if ($guest.Headers['Location']) { throw "Anonymous API request redirected: $path" }
}

$credentials = @{ username = $Owner.UserName; password = $Owner.GetNetworkCredential().Password }
$missingToken = Assert-Problem (Send-Request POST '/api/auth/login' 'text/html' $credentials -OmitToken) 400 'login without CSRF token'
if ($missingToken.title -notlike 'تعذّر التحقق من الطلب*') { throw 'Expected the Arabic CSRF error.' }

$csrf = Send-Request GET '/api/auth/csrf'
if ($csrf.StatusCode -ne 204) { throw 'Could not issue the anonymous CSRF token.' }
$loginTokenCookie = $session.Cookies.GetCookies($BaseUri)['__Host-XSRF-TOKEN']
$antiforgeryCookie = $session.Cookies.GetCookies($BaseUri)['__Host-Workshop.Antiforgery']
if (-not $loginTokenCookie.Secure -or $loginTokenCookie.HttpOnly -or -not $antiforgeryCookie.Secure -or -not $antiforgeryCookie.HttpOnly) {
    throw 'The CSRF cookie flags did not match their intended use.'
}

$wrongCredentials = @{ username = $Owner.UserName; password = 'Incorrect credentials for the local test' }
$invalid = Assert-Problem (Send-Request POST '/api/auth/login' 'application/json' $wrongCredentials) 401 'incorrect credentials'
if ($invalid.title -cne 'اسم المستخدم أو كلمة المرور غير صحيحة.') { throw 'The invalid login lost its generic error.' }

$empty = Assert-Problem (Send-Request POST '/api/auth/login' 'application/json' @{username = ''; password = ''}) 400 'empty login form'
if (-not $empty.errors.Username -or -not $empty.errors.Password) { throw 'Login input validation lost its fields.' }

$login = Send-Request POST '/api/auth/login' 'application/json' $credentials
$authCookie = $login.Headers['Set-Cookie'] | Where-Object { $_ -like '__Host-Workshop.Auth=*' }
if ($login.StatusCode -ne 204 -or -not $authCookie -or $authCookie -notmatch 'path=/' -or
    $authCookie -notmatch 'secure' -or $authCookie -notmatch 'httponly' -or $authCookie -notmatch 'samesite=lax' -or
    $authCookie -match 'domain=|expires=|max-age=') {
    throw 'Login did not issue the expected host-only session cookie.'
}

$null = Assert-Problem (Send-Request POST '/api/customers' 'text/html' @{name = 'Rejected anonymous token'}) 400 'old CSRF token after login'
if ((Send-Request GET '/api/auth/session').StatusCode -ne 204) { throw 'Authenticated session check failed.' }
$null = Assert-Problem (Send-Request POST '/api/customers' 'text/html' @{name = 'Rejected missing token'} -OmitToken) 400 'workshop write without CSRF token'
$null = Assert-Problem (Send-Request POST '/api/auth/logout' 'text/html' -OmitToken) 400 'logout without CSRF token'
'PASS Authentication, secure cookie flags and CSRF checks'

foreach ($accept in @('application/json', 'text/html', 'application/xml')) {
    $name = Assert-Problem (Send-Request POST '/api/customers' $accept @{name = ''}) 400 "required name ($accept)"
    if ($name.detail -cne 'أدخل اسماً صالحاً.' -or $name.errors['Name'][0] -cne $name.detail) {
        throw "The required field did not return its Arabic validation message ($accept)."
    }

    $width = Assert-Problem (Send-Request POST "$projectPath/items/preview" $accept @{widthCm = 'wide'}) 400 "invalid width ($accept)"
    if ($width.detail -cne 'أدخل العرض بالسنتيمتر كرقم صالح.' -or $width.errors['$.widthCm'][0] -cne $width.detail) {
        throw "Invalid JSON input did not return the safe, field-specific message ($accept)."
    }

    $malformed = Assert-Problem (Send-Request POST '/api/customers' $accept '{') 400 "malformed body ($accept)"
    if ($malformed.detail -cne 'تعذّرت قراءة بيانات الطلب. تحقّق من البيانات المرسلة.' -or -not $malformed.errors.Count) {
        throw "Malformed JSON did not return the safe body message ($accept)."
    }

    $business = Assert-Problem (Send-Request POST '/api/projects' $accept @{customerId = [long]::MaxValue; title = 'Error check'}) 400 "business validation ($accept)"
    if ($business.detail -cne 'اختر زبوناً موجوداً للمشروع.') { throw "The business error message changed ($accept)." }

    $missing = Assert-Problem (Send-Request GET '/api/customers/9223372036854775807' $accept) 404 "missing customer ($accept)"
    if ($missing.detail -cne 'الزبون غير موجود.') { throw "The missing record lost its message ($accept)." }

    $conflict = Assert-Problem (Send-Request DELETE $linkedCustomerPath $accept) 409 "linked customer ($accept)"
    if ($conflict.detail -cne 'تعذّر الحفظ بسبب تعارض في البيانات المرتبطة.') { throw "The conflict lost its message ($accept)." }

    $unexpected = Assert-Problem (Send-Request GET $invalidItemPath $accept) 500 "invalid saved layout ($accept)"
    if ($unexpected.detail) { throw "The HTTP 500 exposed an internal error detail ($accept)." }

    "PASS Validation, 400, 404, 409, 500 with Accept $accept"
}

$unknown = Assert-Problem (Send-Request GET '/api/unknown-error-check' 'text/html') 404 'unknown API path'
if ($unknown.title -cne 'مسار خدمة الورشة غير متاح') { throw 'The unknown API route did not preserve its title.' }

$response = Send-Request PATCH '/api/customers' 'text/html'
$null = Assert-Problem $response 405 'unsupported customer method'
$allowed = ($response.Headers['Allow'] -join ',') -split ',' | ForEach-Object { $_.Trim() } | Sort-Object -Unique
if (($allowed -join ',') -cne 'GET,POST') { throw 'The customer route did not return the expected Allow methods.' }

$response = Send-Request GET "$projectPath/items/$InvalidItemId/preview" 'text/html'
$null = Assert-Problem $response 405 'browser GET on a POST-only API route'
if (($response.Headers['Allow'] -join '') -cne 'POST') { throw 'The preview route did not preserve Allow: POST.' }
'PASS API routing: 404, 405 and Allow'

foreach ($path in @('/', "/projects/$ProjectId", "/projects/$ProjectId/drawing/new")) {
    $response = Send-Request GET $path 'text/html'
    if ([int]$response.StatusCode -ne 200 -or (Read-ResponseText $response) -notmatch '<app-root>') {
        throw "Angular did not serve the page for $path."
    }
}

$head = Send-Request HEAD "/projects/$ProjectId" 'text/html'
if ([int]$head.StatusCode -ne 200 -or (Read-ResponseText $head)) { throw 'Angular HEAD navigation should return no body.' }

foreach ($path in @('/missing-error-check.js', '/swagger/unknown-error-check')) {
    $response = Send-Request GET $path 'text/html'
    if ([int]$response.StatusCode -ne 404 -or (Read-ResponseText $response) -match '<app-root>') {
        throw "A missing static file or Swagger path served Angular: $path"
    }
}
'PASS Angular root, deep links, HEAD, static and Swagger routing'

if ((Send-Request POST '/api/auth/logout').StatusCode -ne 204) { throw 'Logout failed.' }
$null = Assert-Problem (Send-Request GET '/api/projects' 'text/html') 401 'protected API after sign-out'
'PASS Sign-out clears browser access'

$null = Send-Request GET '/api/auth/csrf'
$rejected = $false
for ($attempt = 0; $attempt -lt 6; $attempt++) {
    $response = Send-Request POST '/api/auth/login' 'text/html' $wrongCredentials
    if ($response.StatusCode -eq 429) {
        $null = Assert-Problem $response 429 'login rate limit'
        $rejected = $true
        break
    }
    $null = Assert-Problem $response 401 'invalid limited login'
}
if (-not $rejected) { throw 'Repeated login attempts did not return 429.' }
'PASS Login rate limit'
