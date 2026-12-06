// الهدف: تعريف طلب تفعيل مادة أو إيقاف إتاحتها للتصاميم الجديدة.
// Purpose: Define the request to enable or disable a material for new designs.

using System.Text.Json.Serialization;

namespace Workshop.Business.Contracts.Materials;

/// <summary>Change to the availability of a catalog material.</summary>
public sealed class MaterialStatusRequest
{
    /// <summary>True to enable new selections and false to disable them.</summary>
    [JsonRequired]
    public bool IsActive { get; init; }
}
