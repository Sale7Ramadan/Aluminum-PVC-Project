// الهدف: تعريف بيانات الدفعة المحفوظة التي يرجعها الخادم.
// Purpose: Define the saved payment data returned by the API.

namespace Workshop.Business.DTO.Payments;

/// <summary>A stored project payment in its primary currency.</summary>
/// <param name="Id">Payment identifier.</param>
/// <param name="Amount">Amount credited to the project.</param>
/// <param name="PaymentDate">Payment date.</param>
/// <param name="Note">Optional reference.</param>
public sealed record PaymentResponse(
    long Id,
    decimal Amount,
    DateOnly PaymentDate,
    string? Note);
