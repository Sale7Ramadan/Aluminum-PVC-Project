// الهدف: تعريف حقول إنشاء مادة في الكتالوج أو تعديلها وقواعد التحقق منها.
// Purpose: Define and validate the fields accepted when creating or editing a catalog material.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business.Contracts.Materials;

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
