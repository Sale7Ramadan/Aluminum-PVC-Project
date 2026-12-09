// الهدف: عرض بيانات المسودة المختصرة ضمن المشروع.
// Purpose: Provide the draft metadata needed by the project list.

namespace Workshop.Business.DTO.DrawingDrafts;

/// <summary>List entry for a saved drawing draft.</summary>
/// <param name="ProjectId">Owning project identifier.</param>
/// <param name="DraftId">Draft identifier within the project.</param>
/// <param name="ItemId">Linked saved item, when it still exists.</param>
/// <param name="Revision">Current revision.</param>
/// <param name="UpdatedAt">UTC time of the last save.</param>
public sealed record DrawingDraftSummaryResponse(long ProjectId, string DraftId, long? ItemId, int Revision, DateTime UpdatedAt);
