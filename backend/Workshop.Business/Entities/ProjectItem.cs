// الهدف: القطعة المسعّرة وقياساتها وبيانات رسمها وموادها.
// Purpose: The priced item with its dimensions, layout, and materials.

using System.Text.Json;

namespace Workshop.Business.Entities;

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
