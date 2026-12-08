// الهدف: ضبط تخزين مسودات الرسم وعلاقاتها ومراجعة التزامن.
// Purpose: Map drawing draft storage, relationships, and the concurrency revision.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class DrawingDraftConfiguration : IEntityTypeConfiguration<DrawingDraft>
{
    public void Configure(EntityTypeBuilder<DrawingDraft> builder)
    {
        builder.ToTable("drawing_drafts");
        builder.HasKey(draft => new { draft.ProjectId, draft.DraftId });
        builder.Property(draft => draft.DraftId).HasMaxLength(32);
        builder.Property(draft => draft.DesignJson).HasColumnType("jsonb");
        builder.Property(draft => draft.Revision).IsConcurrencyToken();
        builder.HasOne<Project>().WithMany().HasForeignKey(draft => draft.ProjectId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<ProjectItem>().WithMany().HasForeignKey(draft => draft.ItemId).OnDelete(DeleteBehavior.SetNull);
    }
}
