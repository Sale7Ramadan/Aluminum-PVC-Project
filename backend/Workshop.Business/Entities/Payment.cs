// الهدف: دفعة مالية مسجّلة ضمن المشروع.
// Purpose: A payment recorded for a project.

namespace Workshop.Business.Entities;

/// <summary>A payment credited to a project in its primary currency.</summary>
public sealed class Payment
{
    /// <summary>Payment identifier.</summary>
    public long Id { get; set; }

    /// <summary>Project credited with the payment.</summary>
    public long ProjectId { get; set; }

    /// <summary>Positive amount in USD.</summary>
    public decimal Amount { get; set; }

    /// <summary>Calendar date entered by the workshop.</summary>
    public DateOnly PaymentDate { get; set; }

    /// <summary>Optional payment reference or note.</summary>
    public string? Note { get; set; }
}
