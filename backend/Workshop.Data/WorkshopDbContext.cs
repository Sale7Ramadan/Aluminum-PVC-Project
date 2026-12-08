using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Workshop.Data.Configurations;

namespace Workshop.Data;

/// <summary>Maps workshop entities to the PostgreSQL schema.</summary>
/// <remarks>PostgreSQL xmin tokens detect concurrent edits without adding user columns.</remarks>
/// <param name="options">Database provider and connection settings.</param>
public sealed class WorkshopDbContext(DbContextOptions<WorkshopDbContext> options) : DbContext(options)
{
    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder model)
    {
        model.ApplyConfiguration(new CustomerConfiguration());

        model.ApplyConfiguration(new MaterialConfiguration());

        model.ApplyConfiguration(new ProjectConfiguration());

        model.ApplyConfiguration(new ProjectItemConfiguration());

        var line = model.Entity<ProjectItemMaterial>();
        line.ToTable("project_item_materials");
        line.Property(x => x.CalculatedQuantity).HasPrecision(30, 6);
        line.Property(x => x.CostPriceSnapshot).HasPrecision(14, 4);
        line.Property(x => x.SellPriceSnapshot).HasPrecision(14, 4);
        line.Property(x => x.SubtotalCost).HasPrecision(30, 2);
        line.Property(x => x.SubtotalSell).HasPrecision(30, 2);
        line.HasOne(x => x.Material).WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        line.HasIndex(x => new { x.ProjectItemId, x.MaterialId }).IsUnique();

        var payment = model.Entity<Payment>();
        payment.ToTable("payments", t => t.HasCheckConstraint("ck_payment_amount", "amount > 0"));
        payment.Property(x => x.Amount).HasPrecision(16, 2);
        payment.Property(x => x.Note).HasMaxLength(500);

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
