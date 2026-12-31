// الهدف: ضبط تخزين القوالب وحماية التعديلات المتزامنة.
// Purpose: Map templates and guard against concurrent writes.
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

/// <summary>Maps the template table.</summary>
public sealed class DrawingTemplateConfiguration : IEntityTypeConfiguration<DrawingTemplate>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<DrawingTemplate> builder)
    {
        builder.ToTable("drawing_templates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80);
        builder.Property(x => x.Category).HasMaxLength(40);
        builder.Property(x => x.Design).HasColumnType("jsonb");
        builder.Property(x => x.Revision).IsConcurrencyToken();
    }
}
