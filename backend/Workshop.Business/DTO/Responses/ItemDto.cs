// الهدف: تعريف ردّ القطعة مع رسمها وأسعارها وتفاصيل موادها.
// Purpose: Define the item response with its geometry, prices, and material breakdown.

using Workshop.Business.Contracts.Items;

namespace Workshop.Business.DTO.Responses;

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
