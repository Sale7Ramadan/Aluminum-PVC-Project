// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;
namespace Workshop.Data.Configurations;

/// <summary>Catalogue mapping.</summary>
public sealed class ProfileCatalogConfiguration : IEntityTypeConfiguration<ProfileCatalog>
{
    /// <summary>Map JSON and revision.</summary>
    public void Configure(EntityTypeBuilder<ProfileCatalog> builder)
    {
        builder.ToTable("profile_catalog");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Content).HasColumnType("jsonb");
        builder.Property(x => x.Revision).IsConcurrencyToken();
    }
}
