// الهدف: تنفيذ استعلامات مسودات الرسم وحفظها ضمن سياق الورشة الحالي.
// Purpose: Query and stage drawing drafts through the existing workshop context.

using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.DTO.DrawingDrafts;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores project-scoped drawing drafts in PostgreSQL.</summary>
public sealed class DrawingDraftRepository(WorkshopDbContext db) : IDrawingDraftRepository
{
    /// <inheritdoc />
    public Task<bool> ProjectExistsAsync(long projectId, CancellationToken ct)
    {
        return db.Set<Project>().AnyAsync(project => project.Id == projectId, ct);
    }

    /// <inheritdoc />
    public Task<bool> ItemExistsAsync(long projectId, long itemId, CancellationToken ct)
    {
        return db.Set<ProjectItem>().AnyAsync(item => item.Id == itemId && item.ProjectId == projectId, ct);
    }

    /// <inheritdoc />
    public Task<DrawingDraftSummaryResponse[]> ListAsync(long projectId, CancellationToken ct)
    {
        return db.Set<DrawingDraft>()
            .Where(draft => draft.ProjectId == projectId)
            .OrderByDescending(draft => draft.UpdatedAt)
            .ThenBy(draft => draft.DraftId)
            .Select(draft => new DrawingDraftSummaryResponse(
                draft.ProjectId, draft.DraftId, draft.ItemId, draft.Revision, draft.UpdatedAt))
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<DrawingDraft?> FindAsync(long projectId, string draftId, CancellationToken ct)
    {
        return db.Set<DrawingDraft>().SingleOrDefaultAsync(
            draft => draft.ProjectId == projectId && draft.DraftId == draftId, ct);
    }

    /// <inheritdoc />
    public void Add(DrawingDraft draft)
    {
        db.Set<DrawingDraft>().Add(draft);
    }

    /// <inheritdoc />
    public void Remove(DrawingDraft draft)
    {
        db.Set<DrawingDraft>().Remove(draft);
    }
}
