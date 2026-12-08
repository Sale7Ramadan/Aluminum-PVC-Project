// الهدف: عقود إنشاء المشاريع وتعديلها وردود الملخص والتفاصيل والمجاميع.
// Purpose: Project creation and update requests, summaries, details, and totals.

using System.ComponentModel.DataAnnotations;
using Workshop.Business.DTO.Requests;

namespace Workshop.Business.DTO;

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

/// <summary>Creates a job and optionally prices its initial items in the same database transaction.</summary>
public sealed class ProjectCreateRequest : ProjectRequest
{
    /// <summary>Initial item designs to price and save with the project.</summary>
    [Required, MaxLength(100)]
    public ItemRequest[] Items { get; init; } = [];
}
