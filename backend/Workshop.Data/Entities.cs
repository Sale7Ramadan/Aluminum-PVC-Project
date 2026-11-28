using System.Text.Json;

namespace Workshop.Data;

/// <summary>A workshop customer and their contact details.</summary>
public sealed class Customer
{
    /// <summary>Customer identifier.</summary>
    public long Id { get; set; }

    /// <summary>Customer's display name.</summary>
    public string Name { get; set; } = "";

    /// <summary>Optional phone number.</summary>
    public string? Phone { get; set; }

    /// <summary>Optional delivery or installation address.</summary>
    public string? Address { get; set; }

    /// <summary>Optional workshop notes.</summary>
    public string? Notes { get; set; }

    /// <summary>UTC creation time.</summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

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

/// <summary>A customer job with quote adjustments and payment tracking.</summary>
public sealed class Project
{
    /// <summary>Project identifier.</summary>
    public long Id { get; set; }

    /// <summary>Customer who commissioned the job.</summary>
    public long CustomerId { get; set; }

    /// <summary>Linked customer.</summary>
    public Customer Customer { get; set; } = null!;

    /// <summary>Workshop job title.</summary>
    public string Title { get; set; } = "";

    /// <summary>Job stage: draft, in_progress, or completed.</summary>
    public string Status { get; set; } = "draft";

    /// <summary>Currency of the quote and payments.</summary>
    public string Currency { get; set; } = "USD";

    /// <summary>Secondary currency units per USD, stored as metadata.</summary>
    public decimal ExchangeRate { get; set; } = 1m;

    /// <summary>Optional secondary currency code.</summary>
    public string? SecondaryCurrency { get; set; }

    /// <summary>Markup type: none, percent, or fixed.</summary>
    public string ProjectProfitType { get; set; } = "none";

    /// <summary>Project markup percentage or fixed amount.</summary>
    public decimal ProjectProfitValue { get; set; }

    /// <summary>Fixed reduction applied after project markup.</summary>
    public decimal DiscountAmount { get; set; }

    /// <summary>Optional job notes.</summary>
    public string? Notes { get; set; }

    /// <summary>UTC creation time.</summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Priced items belonging to this job.</summary>
    public List<ProjectItem> Items { get; set; } = [];

    /// <summary>Payments recorded for this job.</summary>
    public List<Payment> Payments { get; set; } = [];
}

/// <summary>A priced design repeated one or more times in a project.</summary>
public sealed class ProjectItem
{
    /// <summary>Item identifier.</summary>
    public long Id { get; set; }

    /// <summary>Parent project identifier.</summary>
    public long ProjectId { get; set; }

    /// <summary>Name of the design.</summary>
    public string ItemName { get; set; } = "";

    /// <summary>Number of identical units.</summary>
    public int Quantity { get; set; } = 1;

    /// <summary>Outside width in centimeters.</summary>
    public decimal WidthCm { get; set; }

    /// <summary>Outside height in centimeters.</summary>
    public decimal HeightCm { get; set; }

    /// <summary>JSONB geometry and snapshotted material measurement rules.</summary>
    public JsonElement LayoutJson { get; set; }

    /// <summary>Material cost for one unit.</summary>
    public decimal UnitCostTotal { get; set; }

    /// <summary>Base selling price for one unit.</summary>
    public decimal UnitBaseSellTotal { get; set; }

    /// <summary>Unit markup type: none, percent, or fixed.</summary>
    public string ItemProfitType { get; set; } = "none";

    /// <summary>Unit markup percentage or fixed amount.</summary>
    public decimal ItemProfitValue { get; set; }

    /// <summary>Selling price per unit after its own markup.</summary>
    public decimal UnitFinalPrice { get; set; }

    /// <summary>Snapshotted material lines for this design.</summary>
    public List<ProjectItemMaterial> Materials { get; set; } = [];
}

/// <summary>A material's consumption and price snapshots for an entire item line.</summary>
public sealed class ProjectItemMaterial
{
    /// <summary>Material line identifier.</summary>
    public long Id { get; set; }

    /// <summary>Identifier of the owning item.</summary>
    public long ProjectItemId { get; set; }

    /// <summary>Catalog material identifier.</summary>
    public long MaterialId { get; set; }

    /// <summary>Catalog reference used to display the material name.</summary>
    public Material Material { get; set; } = null!;

    /// <summary>Quantity consumed across all copies of the item.</summary>
    public decimal CalculatedQuantity { get; set; }

    /// <summary>USD purchase price at first selection.</summary>
    public decimal CostPriceSnapshot { get; set; }

    /// <summary>USD selling price at first selection.</summary>
    public decimal SellPriceSnapshot { get; set; }

    /// <summary>Cost across all copies using the captured price.</summary>
    public decimal SubtotalCost { get; set; }

    /// <summary>Base selling amount across all copies using the captured price.</summary>
    public decimal SubtotalSell { get; set; }
}

/// <summary>A payment credited to a project in its primary currency.</summary>
public sealed class Payment
{
    /// <summary>Payment identifier.</summary>
    public long Id { get; set; }

    /// <summary>Project credited with the payment.</summary>
    public long ProjectId { get; set; }

    /// <summary>Positive amount in USD.</summary>
    public decimal Amount { get; set; }

    /// <summary>Calendar date entered by the workshop.</summary>
    public DateOnly PaymentDate { get; set; }

    /// <summary>Optional payment reference or note.</summary>
    public string? Note { get; set; }
}
