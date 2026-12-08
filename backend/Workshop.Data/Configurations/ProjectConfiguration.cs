// الهدف: ضبط حقول المشروع وعلاقاته مع الزبون والقطع والدفعات.
// Purpose: Configure project fields and relationships to the customer, items, and payments.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class ProjectConfiguration : IEntityTypeConfiguration<Project>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<Project> builder)
    {
        builder.ToTable("projects", t =>
        {
            t.HasCheckConstraint("ck_project_status", "status IN ('draft','in_progress','completed')");
            t.HasCheckConstraint("ck_project_profit_type", "project_profit_type IN ('none','percent','fixed')");
            t.HasCheckConstraint("ck_project_amounts", "exchange_rate > 0 AND project_profit_value >= 0 AND discount_amount >= 0");
        });
        builder.Property(x => x.Title).HasMaxLength(160);
        builder.Property(x => x.Status).HasMaxLength(16).HasDefaultValue("draft");
        builder.Property(x => x.Currency).HasMaxLength(3).HasDefaultValue("USD");
        builder.Property(x => x.ExchangeRate).HasPrecision(20, 8).HasDefaultValue(1m);
        builder.Property(x => x.SecondaryCurrency).HasMaxLength(3);
        builder.Property(x => x.ProjectProfitType).HasMaxLength(16).HasDefaultValue("none");
        builder.Property(x => x.ProjectProfitValue).HasPrecision(16, 4).HasDefaultValue(0m);
        builder.Property(x => x.DiscountAmount).HasPrecision(16, 2).HasDefaultValue(0m);
        builder.Property(x => x.Notes).HasMaxLength(2000);
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ProjectId);
        builder.HasMany(x => x.Payments).WithOne().HasForeignKey(x => x.ProjectId);
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
