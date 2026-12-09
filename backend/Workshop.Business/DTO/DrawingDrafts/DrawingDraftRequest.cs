// الهدف: نقل الرسم الكامل وربطه بنسخة المسودة المراد حفظها.
// Purpose: Carry the drawing and the expected revision for a draft save.

using System.Text.Json;

namespace Workshop.Business.DTO.DrawingDrafts;

/// <summary>Input for creating or updating a V2 draft.</summary>
/// <param name="Design">Complete V2 drawing document.</param>
/// <param name="DraftId">Client-generated key supplied when creating a draft.</param>
/// <param name="ItemId">Existing item in the project, when creating a linked draft.</param>
/// <param name="Revision">The last revision read by the client when updating.</param>
public sealed record DrawingDraftRequest(JsonElement Design, string? DraftId = null, long? ItemId = null, int? Revision = null);
