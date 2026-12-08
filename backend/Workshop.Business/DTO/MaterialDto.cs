// الهدف: عقود إنشاء مواد الكتالوج وتعديلها وتفعيلها والردود الخاصة بها.
// Purpose: Catalog material requests, availability changes, and responses.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.DTO;

/// <summary>Current catalog prices and calculation settings.</summary>
public sealed class MaterialRequest
{
    /// <summary>Catalog material name.</summary>
    [Required, StringLength(160)]
    public string Name { get; init; } = "";

    /// <summary>Category: profile, glass, or accessory.</summary>
    [Required, RegularExpression(@"\A(profile|glass|accessory)\z")]
    public string Category { get; init; } = "profile";

    /// <summary>Unit: meter, sqm, or piece.</summary>
    [Required, RegularExpression(@"\A(meter|sqm|piece)\z")]
    public string Unit { get; init; } = "meter";

    /// <summary>Cost per pricing unit in USD.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal CostPrice { get; init; }

    /// <summary>Base selling price per pricing unit in USD.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal SellPrice { get; init; }

    /// <summary>Positive factor dividing each measured quantity.</summary>
    [Range(typeof(decimal), "0.0001", "1000000"), DecimalPlaces(4)]
    public decimal CalculationDivisor { get; init; } = 1m;

    /// <summary>Whether new designs may select this material.</summary>
    public bool IsActive { get; init; } = true;
}

/// <summary>Change to the availability of a catalog material.</summary>
public sealed class MaterialStatusRequest
{
    /// <summary>True to enable new selections and false to disable them.</summary>
    [JsonRequired]
    public bool IsActive { get; init; }
}

/// <summary>A priced material in the catalog.</summary>
/// <param name="Id">Material identifier.</param>
/// <param name="Name">Display name.</param>
/// <param name="Category">Material category.</param>
/// <param name="Unit">Pricing unit.</param>
/// <param name="CostPrice">Current cost per unit in USD.</param>
/// <param name="SellPrice">Current selling price per unit in USD.</param>
/// <param name="CalculationDivisor">Current measurement divisor.</param>
/// <param name="IsActive">Availability for new designs.</param>
/// <param name="CreatedAt">UTC creation time.</param>
public sealed record MaterialResponse(
    long Id,
    string Name,
    string Category,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    decimal CalculationDivisor,
    bool IsActive,
    DateTime CreatedAt);
