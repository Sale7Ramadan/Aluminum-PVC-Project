// الهدف: تعريف بيانات المشروع والمجاميع التي تحتاجها قائمة المشاريع.
// Purpose: Define the project and aggregate values needed for the project list.

using Workshop.Data;

namespace Workshop.Business.Abstractions;

/// <summary>Project metadata and aggregates without loaded child collections.</summary>
/// <param name="Project">Project metadata and customer.</param>
/// <param name="Cost">Sum of unit cost times quantity.</param>
/// <param name="BaseSell">Sum of base selling price times quantity.</param>
/// <param name="ItemTotal">Sum of marked-up prices times quantity.</param>
/// <param name="Paid">Sum of payment amounts.</param>
/// <param name="ItemCount">Number of item lines.</param>
public sealed record ProjectReadModel(Project Project, decimal Cost, decimal BaseSell, decimal ItemTotal, decimal Paid, int ItemCount);
