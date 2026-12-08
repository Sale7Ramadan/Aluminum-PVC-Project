// الهدف: تعريف حساب المعلم وكلمة مروره المشتقة للتخزين.
// Purpose: Define the workshop owner's account and stored password hash.

namespace Workshop.Business.Entities;

/// <summary>The owner account of this workshop installation.</summary>
public sealed class WorkshopUser
{
    /// <summary>The single account identifier allowed by the database.</summary>
    public const int OwnerId = 1;

    /// <summary>The stable identifier used for the owner's session.</summary>
    public int Id { get; init; } = OwnerId;

    /// <summary>The owner's sign-in name.</summary>
    public required string Username { get; init; }

    /// <summary>The password hash produced by the configured ASP.NET Core hasher.</summary>
    public string PasswordHash { get; set; } = "";
}
