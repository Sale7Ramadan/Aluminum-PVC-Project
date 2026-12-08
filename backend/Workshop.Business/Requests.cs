using System.ComponentModel.DataAnnotations;
using Workshop.Business.Contracts.Items;

namespace Workshop.Business;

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

/// <summary>Rejects decimal input beyond the precision the feature supports.</summary>
/// <param name="places">Maximum count of meaningful decimal places.</param>
[AttributeUsage(AttributeTargets.Property)]
public sealed class DecimalPlacesAttribute(int places) : ValidationAttribute("The value has too many decimal places.")
{
    /// <inheritdoc />
    public override bool IsValid(object? value) => value is not decimal number || decimal.Round(number, places) == number;
}
