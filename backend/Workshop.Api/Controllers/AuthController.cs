// الهدف: إصدار جلسة المعلم ورمز حماية الطلبات وإنهاء الجلسة.
// Purpose: Issue and end the owner session and issue antiforgery request tokens.

using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Workshop.Api.Dto.Auth;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;

namespace Workshop.Api.Controllers;

/// <summary>Manages the workshop owner's browser session.</summary>
[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    IWorkshopUserRepository users,
    IWorkshopUnitOfWork unitOfWork,
    IPasswordHasher<WorkshopUser> passwordHasher,
    IAntiforgery antiforgery) : ControllerBase
{
    internal const string LoginRateLimit = "owner-login";
    private const string RequestTokenCookie = "__Host-XSRF-TOKEN";

    /// <summary>Issues an antiforgery token for the caller's current identity.</summary>
    [HttpGet("csrf")]
    [AllowAnonymous]
    public IActionResult Csrf()
    {
        IssueRequestToken();
        return NoContent();
    }

    /// <summary>Validates the owner credentials and starts a browser session.</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(LoginRateLimit)]
    [RequestSizeLimit(16 * 1024)]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        var owner = await users.FindOwnerAsync(ct);
        if (owner is null)
        {
            return InvalidCredentials();
        }

        var verification = passwordHasher.VerifyHashedPassword(owner, owner.PasswordHash, request.Password);
        if (verification == PasswordVerificationResult.Failed ||
            !string.Equals(owner.Username, request.Username.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return InvalidCredentials();
        }

        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
        {
            owner.PasswordHash = passwordHasher.HashPassword(owner, request.Password);
            await unitOfWork.SaveAsync(ct);
        }

        var identity = new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, owner.Id.ToString()), new Claim(ClaimTypes.Name, owner.Username)],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(new ClaimsPrincipal(identity));
        return NoContent();
    }

    /// <summary>Confirms the session and issues a request token bound to it.</summary>
    [HttpGet("session")]
    public IActionResult Session()
    {
        IssueRequestToken();
        return NoContent();
    }

    /// <summary>Removes the session cookie from this browser.</summary>
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync();
        Response.Cookies.Delete(RequestTokenCookie, RequestTokenCookieOptions());
        return NoContent();
    }

    private void IssueRequestToken()
    {
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        Response.Cookies.Append(RequestTokenCookie, tokens.RequestToken!, RequestTokenCookieOptions());
    }

    private static CookieOptions RequestTokenCookieOptions()
    {
        return new CookieOptions { Path = "/", Secure = true, SameSite = SameSiteMode.Strict };
    }

    private ObjectResult InvalidCredentials()
    {
        return Problem(statusCode: StatusCodes.Status401Unauthorized,
            title: "اسم المستخدم أو كلمة المرور غير صحيحة.");
    }
}
