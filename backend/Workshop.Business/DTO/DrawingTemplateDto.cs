// الهدف: فصل بيانات طلب القالب عن الرد.
// Purpose: Keep template input separate from the server response.
using System.Text.Json;
namespace Workshop.Business.DTO;

/// <summary>Template fields supplied by the workshop.</summary>
public record DrawingTemplateRequest(string Name, string Category, JsonElement Design, int? Revision);

/// <summary>Saved template with its current revision.</summary>
public record DrawingTemplateResponse(Guid Id, string Name, string Category, JsonElement Design, int Revision);
