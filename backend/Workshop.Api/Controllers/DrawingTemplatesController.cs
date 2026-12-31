// الهدف: إدارة قوالب الورشة عبر واجهة التطبيق المحمية.
// Purpose: Expose authenticated template operations.
using Microsoft.AspNetCore.Mvc;
using Workshop.Business;
using Workshop.Business.DTO;
namespace Workshop.Api.Controllers;

/// <summary>Reusable workshop templates.</summary>
[ApiController]
[Route("api/drawing-templates")]
[RequestSizeLimit(512 * 1024)]
public sealed class DrawingTemplatesController(DrawingTemplateService service) : ControllerBase
{
    /// <summary>Read saved templates.</summary>
    [HttpGet]
    public Task<DrawingTemplateResponse[]> List(CancellationToken ct)
    {
        return service.ListAsync(ct);
    }

    /// <summary>Save a new template.</summary>
    [HttpPost]
    public Task<DrawingTemplateResponse> Create(DrawingTemplateRequest request, CancellationToken ct)
    {
        return service.SaveAsync(null, request, ct);
    }

    /// <summary>Update a template after revision validation.</summary>
    [HttpPut("{id:guid}")]
    public Task<DrawingTemplateResponse> Update(Guid id, DrawingTemplateRequest request, CancellationToken ct)
    {
        return service.SaveAsync(id, request, ct);
    }

    /// <summary>Remove a template.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int revision, CancellationToken ct)
    {
        await service.DeleteAsync(id, revision, ct);
        return NoContent();
    }
}
