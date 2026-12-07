// الهدف: تعريف المجاميع المالية التي يعرضها الخادم للمشروع.
// Purpose: Define the project financial totals returned by the server.

namespace Workshop.Business.Contracts.Projects;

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
