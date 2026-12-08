// الهدف: بيانات زبون الورشة ووسائل التواصل معه.
// Purpose: The workshop customer's contact data.

namespace Workshop.Business.Entities;

/// <summary>A workshop customer and their contact details.</summary>
public sealed class Customer
{
    /// <summary>Customer identifier.</summary>
    public long Id { get; set; }

    /// <summary>Customer's display name.</summary>
    public string Name { get; set; } = "";

    /// <summary>Optional phone number.</summary>
    public string? Phone { get; set; }

    /// <summary>Optional delivery or installation address.</summary>
    public string? Address { get; set; }

    /// <summary>Optional workshop notes.</summary>
    public string? Notes { get; set; }

    /// <summary>UTC creation time.</summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
