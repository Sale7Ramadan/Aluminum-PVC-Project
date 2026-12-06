// الهدف: تعريف بيانات مادة الكتالوج وأسعارها الحالية في ردّ واجهة برمجة التطبيق.
// Purpose: Define the catalog material and current prices returned by the API.

namespace Workshop.Business.Contracts.Materials;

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
