// الهدف: تعريف اختيار مادة الكتالوج وأساس قياس استهلاكها في القطعة.
// Purpose: Define a selected catalog material and its measurement basis for an item.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business.DTO.Items;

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
