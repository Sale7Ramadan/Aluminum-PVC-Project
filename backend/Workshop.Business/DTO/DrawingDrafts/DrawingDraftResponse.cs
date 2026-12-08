// الهدف: إرجاع مسودة الرسم كاملة عند فتحها أو حفظها.
// Purpose: Return the complete drawing when a draft is opened or saved.

using System.Text.Json;

namespace Workshop.Business.DTO.DrawingDrafts;

/// <summary>A saved drawing draft and the complete design.</summary>
/// <param name="ProjectId">Owning project identifier.</param>
/// <param name="DraftId">Draft identifier within the project.</param>
/// <param name="ItemId">Linked saved item, when it still exists.</param>
/// <param name="Revision">Current revision.</param>
/// <param name="UpdatedAt">UTC time of the last save.</param>
/// <param name="Design">Complete V2 drawing document.</param>
public sealed record DrawingDraftResponse(
    long ProjectId, string DraftId, long? ItemId, int Revision, DateTime UpdatedAt, JsonElement Design);
