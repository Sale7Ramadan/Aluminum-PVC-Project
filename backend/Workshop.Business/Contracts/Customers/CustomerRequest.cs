// الهدف: تعريف حقول إنشاء الزبون وتعديله وقواعد التحقق منها.
// Purpose: Define the fields accepted when creating or updating a customer and their validation rules.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business.Contracts.Customers;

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
