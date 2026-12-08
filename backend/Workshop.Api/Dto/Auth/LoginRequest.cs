// الهدف: تعريف حقول طلب تسجيل الدخول وحدود أحجامها.
// Purpose: Define sign-in input and bound its field sizes.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Api.Dto.Auth;

/// <summary>The credentials submitted by the workshop owner.</summary>
public sealed class LoginRequest
{
    /// <summary>The name entered by the owner.</summary>
    [Required, StringLength(100)]
    public string Username { get; init; } = "";

    /// <summary>The password submitted over HTTPS.</summary>
    [Required, StringLength(1024)]
    public string Password { get; init; } = "";
}
