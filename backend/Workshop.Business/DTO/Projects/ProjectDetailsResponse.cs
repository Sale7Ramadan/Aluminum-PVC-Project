// الهدف: تعريف رد تفاصيل المشروع الذي يجمع ملخصه وقطعه ودفعاته.
// Purpose: Define the project details response with its summary, items, and payments.

using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Responses;

namespace Workshop.Business.DTO.Projects;

/// <summary>Complete project backed by a consistent database snapshot.</summary>
/// <param name="Project">Project metadata and totals.</param>
/// <param name="Items">Priced items with geometry and snapshots.</param>
/// <param name="Payments">Recorded payments in descending date order.</param>
public sealed record ProjectDetailsResponse(
    ProjectSummaryResponse Project,
    IReadOnlyList<ItemDto> Items,
    IReadOnlyList<PaymentResponse> Payments);
