// الهدف: تمثيل مسودة الرسم ومراجعتها وعلاقتها بالمشروع والقطعة.
// Purpose: Represent a drawing draft and its revision, project, and optional item.

using System.Text.Json;

namespace Workshop.Business.Entities;

/// <summary>A saved V2 drawing draft within a project.</summary>
public sealed class DrawingDraft
{
    /// <summary>Identifier of the project that owns the draft.</summary>
    public long ProjectId { get; init; }

    /// <summary>Client-generated identifier scoped to the project.</summary>
    public required string DraftId { get; init; }

    /// <summary>Optional saved item from which the draft was started.</summary>
    public long? ItemId { get; init; }

    /// <summary>The complete validated drawing document.</summary>
    public JsonElement DesignJson { get; set; }

    /// <summary>Concurrency version of the saved drawing.</summary>
    public int Revision { get; set; } = 1;

    /// <summary>UTC time of the latest successful save.</summary>
    public DateTime UpdatedAt { get; set; }
}
