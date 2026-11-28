namespace Workshop.Business;

/// <summary>Customer contact information returned by the API.</summary>
/// <param name="Id">Customer identifier.</param>
/// <param name="Name">Display name.</param>
/// <param name="Phone">Telephone number.</param>
/// <param name="Address">Contact or installation address.</param>
/// <param name="Notes">Workshop notes.</param>
/// <param name="CreatedAt">UTC creation time.</param>
public sealed record CustomerDto(
    long Id,
    string Name,
    string? Phone,
    string? Address,
    string? Notes,
    DateTime CreatedAt);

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
public sealed record MaterialDto(
    long Id,
    string Name,
    string Category,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    decimal CalculationDivisor,
    bool IsActive,
    DateTime CreatedAt);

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
public sealed record ProjectTotalsDto(
    decimal CostTotal,
    decimal BaseSellTotal,
    decimal ItemTotal,
    decimal ProjectMarkup,
    decimal DiscountApplied,
    decimal FinalPrice,
    decimal NetProfit,
    decimal PaidTotal,
    decimal Remaining);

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
public sealed record ProjectDto(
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
    ProjectTotalsDto Totals);

/// <summary>Complete project backed by a consistent database snapshot.</summary>
/// <param name="Project">Project metadata and totals.</param>
/// <param name="Items">Priced items with geometry and snapshots.</param>
/// <param name="Payments">Recorded payments in descending date order.</param>
public sealed record ProjectDetailsDto(
    ProjectDto Project,
    IReadOnlyList<ItemDto> Items,
    IReadOnlyList<PaymentDto> Payments);
