// الهدف: ربط المادة بجدولها وضبط وحداتها ودقة أسعارها.
// Purpose: Configure the catalog material table, units, and price precision.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class MaterialConfiguration : IEntityTypeConfiguration<Material>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<Material> builder)
    {
        builder.ToTable("materials", t =>
        {
            t.HasCheckConstraint("ck_material_category", "category IN ('profile','glass','accessory')");
            t.HasCheckConstraint("ck_material_unit", "unit IN ('meter','sqm','piece')");
            t.HasCheckConstraint("ck_material_prices", "cost_price >= 0 AND sell_price >= 0 AND calculation_divisor > 0");
        });
        builder.Property(x => x.Name).HasMaxLength(160);
        builder.Property(x => x.Category).HasMaxLength(16);
        builder.Property(x => x.Unit).HasMaxLength(16);
        builder.Property(x => x.CostPrice).HasPrecision(14, 4);
        builder.Property(x => x.SellPrice).HasPrecision(14, 4);
        builder.Property(x => x.CalculationDivisor).HasPrecision(14, 4).HasDefaultValue(1m);
        builder.Property(x => x.IsActive).HasDefaultValue(true).HasSentinel(true);
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
