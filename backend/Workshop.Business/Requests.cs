using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Workshop.Business;

/// <summary>Customer contact information used to create or edit a customer.</summary>
public sealed class CustomerRequest
{
    /// <summary>Customer name.</summary>
    [Required, StringLength(160)]
    public string Name { get; init; } = "";

    /// <summary>Optional phone number.</summary>
    [StringLength(60)]
    public string? Phone { get; init; }

    /// <summary>Optional installation address.</summary>
    [StringLength(300)]
    public string? Address { get; init; }

    /// <summary>Optional customer notes.</summary>
    [StringLength(2000)]
    public string? Notes { get; init; }
}

/// <summary>Current catalog prices and calculation settings.</summary>
public sealed class MaterialRequest
{
    /// <summary>Catalog material name.</summary>
    [Required, StringLength(160)]
    public string Name { get; init; } = "";

    /// <summary>Category: profile, glass, or accessory.</summary>
    [Required, RegularExpression(@"\A(profile|glass|accessory)\z")]
    public string Category { get; init; } = "profile";

    /// <summary>Unit: meter, sqm, or piece.</summary>
    [Required, RegularExpression(@"\A(meter|sqm|piece)\z")]
    public string Unit { get; init; } = "meter";

    /// <summary>Cost per pricing unit in USD.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal CostPrice { get; init; }

    /// <summary>Base selling price per pricing unit in USD.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal SellPrice { get; init; }

    /// <summary>Positive factor dividing each measured quantity.</summary>
    [Range(typeof(decimal), "0.0001", "1000000"), DecimalPlaces(4)]
    public decimal CalculationDivisor { get; init; } = 1m;

    /// <summary>Whether new designs may select this material.</summary>
    public bool IsActive { get; init; } = true;
}

/// <summary>Change to the availability of a catalog material.</summary>
public sealed class MaterialStatusRequest
{
    /// <summary>True to enable new selections and false to disable them.</summary>
    [JsonRequired]
    public bool IsActive { get; init; }
}

/// <summary>Project details and quote-wide price adjustments.</summary>
public class ProjectRequest
{
    /// <summary>Identifier of an existing customer.</summary>
    [Range(1L, long.MaxValue)]
    public long CustomerId { get; init; }

    /// <summary>Project title.</summary>
    [Required, StringLength(160)]
    public string Title { get; init; } = "";

    /// <summary>Stage: draft, in_progress, or completed.</summary>
    [Required, RegularExpression(@"\A(draft|in_progress|completed)\z")]
    public string Status { get; init; } = "draft";

    /// <summary>Primary currency, USD for this version.</summary>
    [Required, RegularExpression(@"\AUSD\z")]
    public string Currency { get; init; } = "USD";

    /// <summary>Secondary currency units per USD.</summary>
    [Range(typeof(decimal), "0.00000001", "1000000000"), DecimalPlaces(8)]
    public decimal ExchangeRate { get; init; } = 1m;

    /// <summary>Optional three-letter secondary currency code, for future conversion.</summary>
    [RegularExpression(@"\A[A-Z]{3}\z")]
    public string? SecondaryCurrency { get; init; }

    /// <summary>Markup: none, percent, or fixed.</summary>
    [Required, RegularExpression(@"\A(none|percent|fixed)\z")]
    public string ProjectProfitType { get; init; } = "none";

    /// <summary>Project markup percentage or fixed USD amount.</summary>
    [Range(typeof(decimal), "0", "1000000"), DecimalPlaces(4)]
    public decimal ProjectProfitValue { get; init; }

    /// <summary>Fixed USD deduction after all markups.</summary>
    [Range(typeof(decimal), "0", "1000000000"), DecimalPlaces(2)]
    public decimal DiscountAmount { get; init; }

    /// <summary>Optional job notes.</summary>
    [StringLength(2000)]
    public string? Notes { get; init; }
}

/// <summary>Creates a job and optionally prices its initial items in the same database transaction.</summary>
public sealed class ProjectCreateRequest : ProjectRequest
{
    /// <summary>Initial item designs to price and save with the project.</summary>
    [Required, MaxLength(100)]
    public ItemRequest[] Items { get; init; } = [];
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
