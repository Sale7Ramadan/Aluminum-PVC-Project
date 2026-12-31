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
        model.ApplyConfiguration(new ProfileCatalogConfiguration());
        model.ApplyConfiguration(new CustomerConfiguration());
        model.ApplyConfiguration(new MaterialConfiguration());
        model.ApplyConfiguration(new ProjectConfiguration());
        model.ApplyConfiguration(new ProjectItemConfiguration());
        model.ApplyConfiguration(new ProjectItemMaterialConfiguration());
        model.ApplyConfiguration(new PaymentConfiguration());
        model.ApplyConfiguration(new WorkshopUserConfiguration());
        model.ApplyConfiguration(new DrawingDraftConfiguration());
        model.ApplyConfiguration(new DrawingTemplateConfiguration());

        foreach (var entity in model.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                property.SetColumnName(Regex.Replace(property.Name, "(?<!^)[A-Z]", "_$0").ToLowerInvariant());
            }
        }
    }
}
