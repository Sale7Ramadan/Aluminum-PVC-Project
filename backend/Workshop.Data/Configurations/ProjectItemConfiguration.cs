// الهدف: ضبط دقة القياسات والأسعار وتخزين الرسم وعلاقة مواد القطعة.
// Purpose: Configure item measurement and price precision, layout storage, and the material relationship.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class ProjectItemConfiguration : IEntityTypeConfiguration<ProjectItem>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<ProjectItem> builder)
    {
        builder.ToTable("project_items", t =>
        {
            t.HasCheckConstraint("ck_item_dimensions", "width_cm > 0 AND height_cm > 0 AND quantity > 0");
            t.HasCheckConstraint("ck_item_profit", "item_profit_type IN ('none','percent','fixed') AND item_profit_value >= 0");
        });
        builder.Property(x => x.ItemName).HasMaxLength(160);
        builder.Property(x => x.Quantity).HasDefaultValue(1);
        builder.Property(x => x.WidthCm).HasPrecision(12, 2);
        builder.Property(x => x.HeightCm).HasPrecision(12, 2);
        builder.Property(x => x.LayoutJson).HasColumnType("jsonb");
        builder.Property(x => x.UnitCostTotal).HasPrecision(30, 2);
        builder.Property(x => x.UnitBaseSellTotal).HasPrecision(30, 2);
        builder.Property(x => x.ItemProfitType).HasMaxLength(16).HasDefaultValue("none");
        builder.Property(x => x.ItemProfitValue).HasPrecision(16, 4).HasDefaultValue(0m);
        builder.Property(x => x.UnitFinalPrice).HasPrecision(30, 2);
        builder.HasMany(x => x.Materials).WithOne().HasForeignKey(x => x.ProjectItemId);
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
