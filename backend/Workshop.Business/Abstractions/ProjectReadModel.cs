// الهدف: تعريف بيانات المشروع والمجاميع التي تحتاجها قائمة المشاريع.
// Purpose: Define the project and aggregate values needed for the project list.

namespace Workshop.Business.Abstractions;

/// <summary>Project list fields and the aggregates used to calculate totals.</summary>
public sealed record ProjectReadModel(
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
    decimal Cost,
    decimal BaseSell,
    decimal ItemTotal,
    decimal Paid);
