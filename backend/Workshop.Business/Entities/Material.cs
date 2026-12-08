// الهدف: مادة الكتالوج وأسعارها ووحدة تسعيرها.
// Purpose: A catalog material, its prices, and its pricing unit.

namespace Workshop.Business.Entities;

/// <summary>A catalog material with current USD prices and a purchasing conversion.</summary>
public sealed class Material
{
    /// <summary>Material identifier.</summary>
    public long Id { get; set; }

    /// <summary>Catalog display name.</summary>
    public string Name { get; set; } = "";

    /// <summary>Catalog category: profile, glass, or accessory.</summary>
    public string Category { get; set; } = "profile";

    /// <summary>Pricing unit: meter, sqm, or piece.</summary>
    public string Unit { get; set; } = "meter";

    /// <summary>Current purchase price per pricing unit.</summary>
    public decimal CostPrice { get; set; }

    /// <summary>Current selling price per pricing unit.</summary>
    public decimal SellPrice { get; set; }

    /// <summary>Positive divisor applied to the measured consumption.</summary>
    public decimal CalculationDivisor { get; set; } = 1m;

    /// <summary>Whether the material is available for new selections.</summary>
    public bool IsActive { get; set; } = true;

    /// <summary>UTC creation time.</summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
