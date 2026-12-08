// الهدف: عقود طلبات الزبائن والردود التي ترجعها واجهة برمجة التطبيق.
// Purpose: Customer requests and responses used by the API.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business.DTO;

/// <summary>Customer contact information used to create or edit a customer.</summary>
public sealed class CustomerRequest
{
    /// <summary>Customer name.</summary>
    [Required, StringLength(160)]
    public string Name { get; init; } = "";

    /// <summary>Optional phone number.</summary>
    [StringLength(60)]
    public string? Phone { get; init; }

    /// <summary>Optional installation address.</summary>
    [StringLength(300)]
    public string? Address { get; init; }

    /// <summary>Optional customer notes.</summary>
    [StringLength(2000)]
    public string? Notes { get; init; }
}

/// <summary>Customer contact information returned by the API.</summary>
/// <param name="Id">Customer identifier.</param>
/// <param name="Name">Display name.</param>
/// <param name="Phone">Telephone number.</param>
/// <param name="Address">Contact or installation address.</param>
/// <param name="Notes">Workshop notes.</param>
/// <param name="CreatedAt">UTC creation time.</param>
public sealed record CustomerResponse(
    long Id,
    string Name,
    string? Phone,
    string? Address,
    string? Notes,
    DateTime CreatedAt);
