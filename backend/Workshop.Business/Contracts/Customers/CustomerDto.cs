// الهدف: تعريف بيانات الزبون التي ترجعها واجهة برمجة التطبيق.
// Purpose: Define the customer data returned by the API.

namespace Workshop.Business.Contracts.Customers;

/// <summary>Customer contact information returned by the API.</summary>
/// <param name="Id">Customer identifier.</param>
/// <param name="Name">Display name.</param>
/// <param name="Phone">Telephone number.</param>
/// <param name="Address">Contact or installation address.</param>
/// <param name="Notes">Workshop notes.</param>
/// <param name="CreatedAt">UTC creation time.</param>
public sealed record CustomerDto(
    long Id,
    string Name,
    string? Phone,
    string? Address,
    string? Notes,
    DateTime CreatedAt);
