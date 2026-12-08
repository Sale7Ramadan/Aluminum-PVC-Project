// الهدف: تعريف ملخص المشروع مع بيانات الزبون وعدد القطع والمجاميع.
// Purpose: Define the project summary with customer details, item count, and totals.

using Workshop.Business.DTO.Responses;

namespace Workshop.Business.Contracts.Projects;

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
