// الهدف: تعريف حقول المشروع المشتركة بين الإنشاء والتعديل وقواعد التحقق منها.
// Purpose: Define and validate the project fields shared by creation and editing.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business.Contracts.Projects;

/// <summary>Project details and quote-wide price adjustments.</summary>
public class ProjectRequest
{
    /// <summary>Identifier of an existing customer.</summary>
    [Range(1L, long.MaxValue)]
    public long CustomerId { get; init; }

    /// <summary>Project title.</summary>
    [Required, StringLength(160)]
    public string Title { get; init; } = "";

    /// <summary>Stage: draft, in_progress, or completed.</summary>
    [Required, RegularExpression(@"\A(draft|in_progress|completed)\z")]
    public string Status { get; init; } = "draft";

    /// <summary>Primary currency, USD for this version.</summary>
    [Required, RegularExpression(@"\AUSD\z")]
    public string Currency { get; init; } = "USD";

    /// <summary>Secondary currency units per USD.</summary>
    [Range(typeof(decimal), "0.00000001", "1000000000"), DecimalPlaces(8)]
    public decimal ExchangeRate { get; init; } = 1m;

    /// <summary>Optional three-letter secondary currency code, for future conversion.</summary>
    [RegularExpression(@"\A[A-Z]{3}\z")]
    public string? SecondaryCurrency { get; init; }

    /// <summary>Markup: none, percent, or fixed.</summary>
    [Required, RegularExpression(@"\A(none|percent|fixed)\z")]
    public string ProjectProfitType { get; init; } = "none";

    /// <summary>Project markup percentage or fixed USD amount.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal ProjectProfitValue { get; init; }

    /// <summary>Fixed USD deduction after all markups.</summary>
    [Range(typeof(decimal), "0", "1000000000"), DecimalPlaces(2)]
    public decimal DiscountAmount { get; init; }

    /// <summary>Optional job notes.</summary>
    [StringLength(2000)]
    public string? Notes { get; init; }
}
