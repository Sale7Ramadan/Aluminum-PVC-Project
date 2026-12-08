// الهدف: تعريف حقول المادة التي تحتاجها عملية التسعير.
// Purpose: Define the catalog fields required by pricing.

namespace Workshop.Business.Abstractions;

/// <summary>Catalog values used when pricing a material selection.</summary>
public sealed record MaterialPricingInput(
    long Id,
    string Name,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    decimal CalculationDivisor,
    bool IsActive);
