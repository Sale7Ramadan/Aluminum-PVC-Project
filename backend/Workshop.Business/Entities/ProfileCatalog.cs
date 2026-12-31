// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using System.Text.Json;
namespace Workshop.Business.Entities;

/// <summary>Workshop catalogue document.</summary>
public sealed class ProfileCatalog
{
    /// <summary>Singleton key.</summary>
    public int Id { get; set; }
    /// <summary>Optimistic concurrency token.</summary>
    public int Revision { get; set; }
    /// <summary>Validated profiles and systems.</summary>
    public JsonElement Content { get; set; }
}
