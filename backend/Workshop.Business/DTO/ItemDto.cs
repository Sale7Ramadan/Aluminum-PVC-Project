// الهدف: عقود معاينة القطعة وحفظها وردود تسعيرها وتعريف الرسم المشترك.
// Purpose: Item preview and save requests, priced responses, and the shared drawing layout.

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business.DTO;

/// <summary>A catalog material and how much of the design consumes it.</summary>
public sealed class MaterialSelectionRequest
{
    /// <summary>Existing catalog material identifier.</summary>
    [Range(1L, long.MaxValue)]
    public long MaterialId { get; init; }

    /// <summary>Measurement basis: perimeter, vertical_dividers, horizontal_dividers, all_dividers, area, piece, or panels.</summary>
    [Required, RegularExpression(@"\A(perimeter|vertical_dividers|horizontal_dividers|all_dividers|area|piece|panels)\z")]
    public string Usage { get; init; } = "";

    /// <summary>Number of applications of this measurement per unit.</summary>
    [Range(typeof(decimal), "0.0001", "10000"), DecimalPlaces(4)]
    public decimal Multiplier { get; init; } = 1m;
}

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
