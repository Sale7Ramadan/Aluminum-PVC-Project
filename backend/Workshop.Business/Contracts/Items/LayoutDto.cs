// الهدف: تعريف تقسيمات الرسم القديم كما يستقبلها ويرجعها الخادم.
// Purpose: Define the legacy drawing dividers accepted and returned by the API.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.Contracts.Items;

/// <summary>Rectangular layout with full-span vertical and horizontal dividers.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class LayoutDto
{
    /// <summary>Divider positions as percentages of the width measured from the left.</summary>
    [Required, MaxLength(20)]
    public decimal[] VerticalDividers { get; init; } = [];

    /// <summary>Divider positions as percentages of the height measured from the top.</summary>
    [Required, MaxLength(20)]
    public decimal[] HorizontalDividers { get; init; } = [];
}
