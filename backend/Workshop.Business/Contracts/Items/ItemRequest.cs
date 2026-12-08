// الهدف: تعريف حقول معاينة تسعير القطعة أو حفظها وقواعد التحقق منها.
// Purpose: Define and validate the fields for previewing or saving a project item.

using System.ComponentModel.DataAnnotations;
using Workshop.Business.DTO.Requests;
using Workshop.Business.DTO.Shared;

namespace Workshop.Business.Contracts.Items;

/// <summary>Input for previewing or saving a project item.</summary>
public sealed class ItemRequest
{
    /// <summary>Design name.</summary>
    [Required, StringLength(160)]
    public string ItemName { get; init; } = "";

    /// <summary>Number of identical copies.</summary>
    [Range(1, 10000)]
    public int Quantity { get; init; } = 1;

    /// <summary>Width in centimeters.</summary>
    [Range(typeof(decimal), "0.01", "10000"), DecimalPlaces(2)]
    public decimal WidthCm { get; init; }

    /// <summary>Height in centimeters.</summary>
    [Range(typeof(decimal), "0.01", "10000"), DecimalPlaces(2)]
    public decimal HeightCm { get; init; }

    /// <summary>Full-span divider coordinates and geometry.</summary>
    [Required]
    public LayoutDto LayoutJson { get; init; } = new();

    /// <summary>Unit markup: none, percent, or fixed.</summary>
    [Required, RegularExpression(@"\A(none|percent|fixed)\z")]
    public string ItemProfitType { get; init; } = "none";

    /// <summary>Unit markup percentage or fixed USD amount.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal ItemProfitValue { get; init; }

    /// <summary>Selected materials with a measurement and multiplier.</summary>
    [Required, MinLength(1), MaxLength(100)]
    public MaterialSelection[] Materials { get; init; } = [];
}
