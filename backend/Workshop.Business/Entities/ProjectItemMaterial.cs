// الهدف: استهلاك مادة القطعة ولقطات أسعارها.
// Purpose: An item's material consumption and price snapshots.

namespace Workshop.Business.Entities;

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
