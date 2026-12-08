// الهدف: ضبط دقة الكميات ولقطات الأسعار وقيد تفرّد المادة لكل قطعة.
// Purpose: Configure quantity and price precision and enforce unique materials per item.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class ProjectItemMaterialConfiguration : IEntityTypeConfiguration<ProjectItemMaterial>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<ProjectItemMaterial> builder)
    {
        builder.ToTable("project_item_materials");
        builder.Property(x => x.CalculatedQuantity).HasPrecision(30, 6);
        builder.Property(x => x.CostPriceSnapshot).HasPrecision(14, 4);
        builder.Property(x => x.SellPriceSnapshot).HasPrecision(14, 4);
        builder.Property(x => x.SubtotalCost).HasPrecision(30, 2);
        builder.Property(x => x.SubtotalSell).HasPrecision(30, 2);
        builder.HasOne(x => x.Material).WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.ProjectItemId, x.MaterialId }).IsUnique();
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
