// الهدف: تحديد عمليات قراءة وكتابة مسودات الرسم ضمن المشروع.
// Purpose: Define project-scoped operations for storing drawing drafts.

using Workshop.Business.DTO.DrawingDrafts;
using Workshop.Business.Entities;

namespace Workshop.Business.Abstractions;

/// <summary>Reads and stages project drawing drafts.</summary>
public interface IDrawingDraftRepository
{
    /// <summary>Checks that a project exists.</summary>
    Task<bool> ProjectExistsAsync(long projectId, CancellationToken ct);

    /// <summary>Checks that a saved item belongs to the project.</summary>
    Task<bool> ItemExistsAsync(long projectId, long itemId, CancellationToken ct);

    /// <summary>Lists draft metadata without loading the drawing documents.</summary>
    Task<DrawingDraftSummaryResponse[]> ListAsync(long projectId, CancellationToken ct);

    /// <summary>Loads a draft within its project.</summary>
    Task<DrawingDraft?> FindAsync(long projectId, string draftId, CancellationToken ct);

    /// <summary>Stages a new draft.</summary>
    void Add(DrawingDraft draft);

    /// <summary>Stages a draft for removal.</summary>
    void Remove(DrawingDraft draft);
}
