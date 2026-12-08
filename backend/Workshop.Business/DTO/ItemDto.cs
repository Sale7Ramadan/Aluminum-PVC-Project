// الهدف: عقود معاينة القطعة وحفظها وردود تسعيرها وتعريف الرسم المشترك.
// Purpose: Item preview and save requests, priced responses, and the shared drawing layout.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.DTO;

/// <summary>Input for previewing or saving a project item.</summary>
public sealed class ItemRequest
{
    /// <summary>Design name.</summary>
    [Required, StringLength(160)]
    public string ItemName { get; init; } = "";

    /// <summary>Number of identical copies.</summary>
    [Range(1, 10000)]
    public int Quantity { get; init; } = 1;

    /// <summary>Width in centimeters.</summary>
    [Range(typeof(decimal), "0.01", "10000"), DecimalPlaces(2)]
    public decimal WidthCm { get; init; }

    /// <summary>Height in centimeters.</summary>
    [Range(typeof(decimal), "0.01", "10000"), DecimalPlaces(2)]
    public decimal HeightCm { get; init; }

    /// <summary>Full-span divider coordinates and geometry.</summary>
    [Required]
    public LayoutDto LayoutJson { get; init; } = new();

    /// <summary>Unit markup: none, percent, or fixed.</summary>
    [Required, RegularExpression(@"\A(none|percent|fixed)\z")]
    public string ItemProfitType { get; init; } = "none";

    /// <summary>Unit markup percentage or fixed USD amount.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal ItemProfitValue { get; init; }

    /// <summary>Selected materials with a measurement and multiplier.</summary>
    [Required, MinLength(1), MaxLength(100)]
    public MaterialSelectionRequest[] Materials { get; init; } = [];
}

/// <summary>A catalog material and how much of the design consumes it.</summary>
public sealed class MaterialSelectionRequest
{
    /// <summary>Existing catalog material identifier.</summary>
    [Range(1L, long.MaxValue)]
    public long MaterialId { get; init; }

    /// <summary>Measurement basis: perimeter, vertical_dividers, horizontal_dividers, all_dividers, area, piece, or panels.</summary>
    [Required, RegularExpression(@"\A(perimeter|vertical_dividers|horizontal_dividers|all_dividers|area|piece|panels)\z")]
    public string Usage { get; init; } = "";

    /// <summary>Number of applications of this measurement per unit.</summary>
    [Range(typeof(decimal), "0.0001", "10000"), DecimalPlaces(4)]
    public decimal Multiplier { get; init; } = 1m;
}

/// <summary>A calculated item design and its material breakdown.</summary>
/// <param name="Id">Saved identifier or zero for a new preview.</param>
/// <param name="ItemName">Design name.</param>
/// <param name="Quantity">Number of identical designs.</param>
/// <param name="WidthCm">Width in centimeters.</param>
/// <param name="HeightCm">Height in centimeters.</param>
/// <param name="LayoutJson">Divider positions.</param>
/// <param name="ItemProfitType">Unit markup mode.</param>
/// <param name="ItemProfitValue">Unit markup input.</param>
/// <param name="UnitCostTotal">Cost for one unit.</param>
/// <param name="UnitBaseSellTotal">Selling price for one unit before markup.</param>
/// <param name="UnitFinalPrice">Selling price for one unit after markup.</param>
/// <param name="UnitProfit">Selling price less cost for one unit.</param>
/// <param name="LineFinalPrice">Final selling price times copy count.</param>
/// <param name="Materials">Material lines with price snapshots.</param>
public sealed record ItemResponse(
    long Id,
    string ItemName,
    int Quantity,
    decimal WidthCm,
    decimal HeightCm,
    LayoutDto LayoutJson,
    string ItemProfitType,
    decimal ItemProfitValue,
    decimal UnitCostTotal,
    decimal UnitBaseSellTotal,
    decimal UnitFinalPrice,
    decimal UnitProfit,
    decimal LineFinalPrice,
    IReadOnlyList<MaterialLineResponse> Materials);

/// <summary>Quantity, rules, and price snapshots for a material line.</summary>
/// <param name="MaterialId">Catalog identifier.</param>
/// <param name="MaterialName">Current catalog display name.</param>
/// <param name="Unit">Snapshotted pricing unit.</param>
/// <param name="Usage">Calculation basis.</param>
/// <param name="Multiplier">Measurement multiplier.</param>
/// <param name="CalculationDivisor">Snapshotted measurement divisor.</param>
/// <param name="CalculatedQuantity">Consumption for all copies.</param>
/// <param name="CostPriceSnapshot">Captured cost per pricing unit.</param>
/// <param name="SellPriceSnapshot">Captured sale price per pricing unit.</param>
/// <param name="SubtotalCost">Material cost across all copies.</param>
/// <param name="SubtotalSell">Base sale amount across all copies.</param>
public sealed record MaterialLineResponse(
    long MaterialId,
    string MaterialName,
    string Unit,
    string Usage,
    decimal Multiplier,
    decimal CalculationDivisor,
    decimal CalculatedQuantity,
    decimal CostPriceSnapshot,
    decimal SellPriceSnapshot,
    decimal SubtotalCost,
    decimal SubtotalSell);

/// <summary>Rectangular layout with full-span vertical and horizontal dividers.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class LayoutDto
{
    /// <summary>Divider positions as percentages of the width measured from the left.</summary>
    [Required, MaxLength(20)]
    public decimal[] VerticalDividers { get; init; } = [];

    /// <summary>Divider positions as percentages of the height measured from the top.</summary>
    [Required, MaxLength(20)]
    public decimal[] HorizontalDividers { get; init; } = [];
}
