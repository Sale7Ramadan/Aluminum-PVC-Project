using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace Workshop.Data;

/// <summary>Maps workshop entities to the PostgreSQL schema.</summary>
/// <remarks>PostgreSQL xmin tokens detect concurrent edits without adding user columns.</remarks>
/// <param name="options">Database provider and connection settings.</param>
public sealed class WorkshopDbContext(DbContextOptions<WorkshopDbContext> options) : DbContext(options)
{
    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder model)
    {
        var customer = model.Entity<Customer>();
        customer.ToTable("customers");
        customer.Property(x => x.Name).HasMaxLength(160);
        customer.Property(x => x.Phone).HasMaxLength(60);
        customer.Property(x => x.Address).HasMaxLength(300);
        customer.Property(x => x.Notes).HasMaxLength(2000);
        customer.Property(x => x.CreatedAt).HasDefaultValueSql("now()");

        var material = model.Entity<Material>();
        material.ToTable("materials", t =>
        {
            t.HasCheckConstraint("ck_material_category", "category IN ('profile','glass','accessory')");
            t.HasCheckConstraint("ck_material_unit", "unit IN ('meter','sqm','piece')");
            t.HasCheckConstraint("ck_material_prices", "cost_price >= 0 AND sell_price >= 0 AND calculation_divisor > 0");
        });
        material.Property(x => x.Name).HasMaxLength(160);
        material.Property(x => x.Category).HasMaxLength(16);
        material.Property(x => x.Unit).HasMaxLength(16);
        material.Property(x => x.CostPrice).HasPrecision(14, 4);
        material.Property(x => x.SellPrice).HasPrecision(14, 4);
        material.Property(x => x.CalculationDivisor).HasPrecision(14, 4).HasDefaultValue(1m);
        material.Property(x => x.IsActive).HasDefaultValue(true).HasSentinel(true);
        material.Property(x => x.CreatedAt).HasDefaultValueSql("now()");

        var project = model.Entity<Project>();
        project.ToTable("projects", t =>
        {
            t.HasCheckConstraint("ck_project_status", "status IN ('draft','in_progress','completed')");
            t.HasCheckConstraint("ck_project_profit_type", "project_profit_type IN ('none','percent','fixed')");
            t.HasCheckConstraint("ck_project_amounts", "exchange_rate > 0 AND project_profit_value >= 0 AND discount_amount >= 0");
        });
        project.Property(x => x.Title).HasMaxLength(160);
        project.Property(x => x.Status).HasMaxLength(16).HasDefaultValue("draft");
        project.Property(x => x.Currency).HasMaxLength(3).HasDefaultValue("USD");
        project.Property(x => x.ExchangeRate).HasPrecision(20, 8).HasDefaultValue(1m);
        project.Property(x => x.SecondaryCurrency).HasMaxLength(3);
        project.Property(x => x.ProjectProfitType).HasMaxLength(16).HasDefaultValue("none");
        project.Property(x => x.ProjectProfitValue).HasPrecision(16, 4).HasDefaultValue(0m);
        project.Property(x => x.DiscountAmount).HasPrecision(16, 2).HasDefaultValue(0m);
        project.Property(x => x.Notes).HasMaxLength(2000);
        project.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        project.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);

        var item = model.Entity<ProjectItem>();
        item.ToTable("project_items", t =>
        {
            t.HasCheckConstraint("ck_item_dimensions", "width_cm > 0 AND height_cm > 0 AND quantity > 0");
            t.HasCheckConstraint("ck_item_profit", "item_profit_type IN ('none','percent','fixed') AND item_profit_value >= 0");
        });
        item.Property(x => x.ItemName).HasMaxLength(160);
        item.Property(x => x.Quantity).HasDefaultValue(1);
        item.Property(x => x.WidthCm).HasPrecision(12, 2);
        item.Property(x => x.HeightCm).HasPrecision(12, 2);
        item.Property(x => x.LayoutJson).HasColumnType("jsonb");
        item.Property(x => x.UnitCostTotal).HasPrecision(30, 2);
        item.Property(x => x.UnitBaseSellTotal).HasPrecision(30, 2);
        item.Property(x => x.ItemProfitType).HasMaxLength(16).HasDefaultValue("none");
        item.Property(x => x.ItemProfitValue).HasPrecision(16, 4).HasDefaultValue(0m);
        item.Property(x => x.UnitFinalPrice).HasPrecision(30, 2);
        project.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ProjectId);

        var line = model.Entity<ProjectItemMaterial>();
        line.ToTable("project_item_materials");
        line.Property(x => x.CalculatedQuantity).HasPrecision(30, 6);
        line.Property(x => x.CostPriceSnapshot).HasPrecision(14, 4);
        line.Property(x => x.SellPriceSnapshot).HasPrecision(14, 4);
        line.Property(x => x.SubtotalCost).HasPrecision(30, 2);
        line.Property(x => x.SubtotalSell).HasPrecision(30, 2);
        item.HasMany(x => x.Materials).WithOne().HasForeignKey(x => x.ProjectItemId);
        line.HasOne(x => x.Material).WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        line.HasIndex(x => new { x.ProjectItemId, x.MaterialId }).IsUnique();

        var payment = model.Entity<Payment>();
        payment.ToTable("payments", t => t.HasCheckConstraint("ck_payment_amount", "amount > 0"));
        payment.Property(x => x.Amount).HasPrecision(16, 2);
        payment.Property(x => x.Note).HasMaxLength(500);
        project.HasMany(x => x.Payments).WithOne().HasForeignKey(x => x.ProjectId);

        customer.Property<uint>("xmin").IsRowVersion();
        material.Property<uint>("xmin").IsRowVersion();
        project.Property<uint>("xmin").IsRowVersion();
        item.Property<uint>("xmin").IsRowVersion();
        line.Property<uint>("xmin").IsRowVersion();
        payment.Property<uint>("xmin").IsRowVersion();

        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                property.SetColumnName(Regex.Replace(property.Name, "(?<!^)[A-Z]", "_$0").ToLowerInvariant());
            }
        }
    }
}
