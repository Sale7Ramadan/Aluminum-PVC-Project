// الهدف: عقود إنشاء المشاريع وتعديلها وردود الملخص والتفاصيل والمجاميع.
// Purpose: Project creation and update requests, summaries, details, and totals.

using System.ComponentModel.DataAnnotations;
using Workshop.Business.DTO.Requests;
using Workshop.Business.DTO.Responses;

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

/// <summary>Project list entry with customer and financial totals.</summary>
/// <param name="Id">Project identifier.</param>
/// <param name="CustomerId">Linked customer identifier.</param>
/// <param name="CustomerName">Current customer name.</param>
/// <param name="Title">Project title.</param>
/// <param name="Status">Current stage.</param>
/// <param name="Currency">Primary currency.</param>
/// <param name="ExchangeRate">Secondary currency units per USD.</param>
/// <param name="SecondaryCurrency">Optional saved secondary currency.</param>
/// <param name="ProjectProfitType">Project markup mode.</param>
/// <param name="ProjectProfitValue">Project markup input.</param>
/// <param name="DiscountAmount">Requested project discount.</param>
/// <param name="Notes">Project notes.</param>
/// <param name="CreatedAt">UTC creation time.</param>
/// <param name="ItemCount">Number of item lines.</param>
/// <param name="Totals">Project financial figures.</param>
public sealed record ProjectResponse(
    long Id,
    long CustomerId,
    string CustomerName,
    string Title,
    string Status,
    string Currency,
    decimal ExchangeRate,
    string? SecondaryCurrency,
    string ProjectProfitType,
    decimal ProjectProfitValue,
    decimal DiscountAmount,
    string? Notes,
    DateTime CreatedAt,
    int ItemCount,
    ProjectTotalsResponse Totals);

/// <summary>Complete project backed by a consistent database snapshot.</summary>
/// <param name="Project">Project metadata and totals.</param>
/// <param name="Items">Priced items with geometry and snapshots.</param>
/// <param name="Payments">Recorded payments in descending date order.</param>
public sealed record ProjectDetailsResponse(
    ProjectResponse Project,
    IReadOnlyList<ItemDto> Items,
    IReadOnlyList<PaymentResponse> Payments);

/// <summary>Project-level quote, profit and payment figures in USD.</summary>
/// <param name="CostTotal">Cost of all items.</param>
/// <param name="BaseSellTotal">Base selling price of all items.</param>
/// <param name="ItemTotal">Selling price with per-item markup.</param>
/// <param name="ProjectMarkup">Additional amount from the project setting.</param>
/// <param name="DiscountApplied">Discount applied up to the available selling amount.</param>
/// <param name="FinalPrice">Quote after both levels of markup and discount.</param>
/// <param name="NetProfit">Final quote less total cost.</param>
/// <param name="PaidTotal">Total credited payments.</param>
/// <param name="Remaining">Final price less paid amount. Negative values represent overpayment.</param>
public sealed record ProjectTotalsResponse(
    decimal CostTotal,
    decimal BaseSellTotal,
    decimal ItemTotal,
    decimal ProjectMarkup,
    decimal DiscountApplied,
    decimal FinalPrice,
    decimal NetProfit,
    decimal PaidTotal,
    decimal Remaining);
