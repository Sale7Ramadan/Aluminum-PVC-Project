// الهدف: بيانات المشروع وعلاقته بالزبون والقطع والدفعات.
// Purpose: The project and its customer, items, and payments.

namespace Workshop.Business.Entities;

/// <summary>A customer job with quote adjustments and payment tracking.</summary>
public sealed class Project
{
    /// <summary>Project identifier.</summary>
    public long Id { get; set; }

    /// <summary>Customer who commissioned the job.</summary>
    public long CustomerId { get; set; }

    /// <summary>Linked customer.</summary>
    public Customer Customer { get; set; } = null!;

    /// <summary>Workshop job title.</summary>
    public string Title { get; set; } = "";

    /// <summary>Job stage: draft, in_progress, or completed.</summary>
    public string Status { get; set; } = "draft";

    /// <summary>Currency of the quote and payments.</summary>
    public string Currency { get; set; } = "USD";

    /// <summary>Secondary currency units per USD, stored as metadata.</summary>
    public decimal ExchangeRate { get; set; } = 1m;

    /// <summary>Optional secondary currency code.</summary>
    public string? SecondaryCurrency { get; set; }

    /// <summary>Markup type: none, percent, or fixed.</summary>
    public string ProjectProfitType { get; set; } = "none";

    /// <summary>Project markup percentage or fixed amount.</summary>
    public decimal ProjectProfitValue { get; set; }

    /// <summary>Fixed reduction applied after project markup.</summary>
    public decimal DiscountAmount { get; set; }

    /// <summary>Optional job notes.</summary>
    public string? Notes { get; set; }

    /// <summary>UTC creation time.</summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Priced items belonging to this job.</summary>
    public List<ProjectItem> Items { get; set; } = [];

    /// <summary>Payments recorded for this job.</summary>
    public List<Payment> Payments { get; set; } = [];
}
