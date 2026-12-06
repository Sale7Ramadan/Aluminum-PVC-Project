using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business;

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

/// <summary>A catalog material and how much of the design consumes it.</summary>
public sealed class MaterialSelection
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

/// <summary>A payment applied to a single project.</summary>
public sealed class PaymentRequest
{
    /// <summary>Positive payment amount in USD.</summary>
    [Range(typeof(decimal), "0.01", "1000000000"), DecimalPlaces(2)]
    public decimal Amount { get; init; }

    /// <summary>Payment calendar date.</summary>
    [JsonRequired]
    public DateOnly PaymentDate { get; init; }

    /// <summary>Optional payment reference.</summary>
    [StringLength(500)]
    public string? Note { get; init; }
}

/// <summary>Rejects decimal input beyond the precision the feature supports.</summary>
/// <param name="places">Maximum count of meaningful decimal places.</param>
[AttributeUsage(AttributeTargets.Property)]
public sealed class DecimalPlacesAttribute(int places) : ValidationAttribute("The value has too many decimal places.")
{
    /// <inheritdoc />
    public override bool IsValid(object? value) => value is not decimal number || decimal.Round(number, places) == number;
}
