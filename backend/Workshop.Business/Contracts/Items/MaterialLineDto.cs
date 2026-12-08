// الهدف: تعريف كمية مادة القطعة ولقطات أسعارها ومبالغها المحسوبة.
// Purpose: Define quantity, price snapshots, and calculated amounts for an item material line.

namespace Workshop.Business.Contracts.Items;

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
