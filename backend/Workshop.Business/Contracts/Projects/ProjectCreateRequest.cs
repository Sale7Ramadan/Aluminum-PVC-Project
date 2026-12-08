// الهدف: تعريف طلب إنشاء المشروع بما يشمل القطع الأولية الاختيارية.
// Purpose: Define the project creation request, including its optional initial items.

using System.ComponentModel.DataAnnotations;
using Workshop.Business.Contracts.Items;

namespace Workshop.Business.Contracts.Projects;

/// <summary>Creates a job and optionally prices its initial items in the same database transaction.</summary>
public sealed class ProjectCreateRequest : ProjectRequest
{
    /// <summary>Initial item designs to price and save with the project.</summary>
    [Required, MaxLength(100)]
    public ItemRequest[] Items { get; init; } = [];
}
