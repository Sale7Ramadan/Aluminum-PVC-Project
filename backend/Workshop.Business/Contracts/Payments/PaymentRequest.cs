// الهدف: تعريف حقول تسجيل دفعة أو تعديلها وقواعد التحقق منها.
// Purpose: Define and validate the fields for recording or editing a project payment.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.Contracts.Payments;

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
