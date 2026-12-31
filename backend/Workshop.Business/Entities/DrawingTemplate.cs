// الهدف: حفظ قالب رسم مستقل عن المشروع.
// Purpose: Store a reusable drawing outside project drafts.
using System.Text.Json;

namespace Workshop.Business.Entities;

/// <summary>Reusable V2 drawing.</summary>
public sealed class DrawingTemplate
{
    /// <summary>Stable template identifier.</summary>
    public Guid Id { get; set; }
    /// <summary>Workshop display name.</summary>
    public required string Name { get; set; }
    /// <summary>Workshop category.</summary>
    public required string Category { get; set; }
    /// <summary>Validated design snapshot.</summary>
    public JsonElement Design { get; set; }
    /// <summary>Revision checked on update or deletion.</summary>
    public int Revision { get; set; }
}
