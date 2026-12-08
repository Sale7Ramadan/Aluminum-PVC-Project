// الهدف: عقود طلب تسجيل الدفعات وتعديلها وبيانات الرد.
// Purpose: Payment requests and responses for recording and editing project payments.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.DTO;

/// <summary>A payment applied to a single project.</summary>
public sealed class PaymentRequest
{
    /// <summary>Positive payment amount in USD.</summary>
    [Range(typeof(decimal), "0.01", "1000000000"), DecimalPlaces(2)]
    public decimal Amount { get; init; }

    /// <summary>Payment calendar date.</summary>
    [JsonRequired]
    public DateOnly PaymentDate { get; init; }

    /// <summary>Optional payment reference.</summary>
    [StringLength(500)]
    public string? Note { get; init; }
}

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
