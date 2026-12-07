namespace Workshop.Business;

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
public sealed record MaterialLineDto(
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
public sealed record ItemDto(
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
    IReadOnlyList<MaterialLineDto> Materials);

/// <summary>A stored project payment in its primary currency.</summary>
/// <param name="Id">Payment identifier.</param>
/// <param name="Amount">Amount credited to the project.</param>
/// <param name="PaymentDate">Payment date.</param>
/// <param name="Note">Optional reference.</param>
public sealed record PaymentDto(
    long Id,
    decimal Amount,
    DateOnly PaymentDate,
    string? Note);
