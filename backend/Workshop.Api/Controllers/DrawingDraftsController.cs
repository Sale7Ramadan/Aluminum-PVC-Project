// الهدف: عرض وإنشاء وتعديل وحذف مسودات الرسم ضمن المشروع.
// Purpose: Expose project-scoped drawing draft operations.

using Microsoft.AspNetCore.Mvc;
using Workshop.Business;
using Workshop.Business.DTO.DrawingDrafts;

namespace Workshop.Api.Controllers;

/// <summary>Reads and saves V2 drawing drafts within a project.</summary>
[ApiController]
[Route("api/projects/{projectId:long}/drawing-drafts")]
public sealed class DrawingDraftsController(DrawingDraftService drafts) : ControllerBase
{
    /// <summary>Lists the project's saved draft metadata.</summary>
    [HttpGet]
    public async Task<ActionResult<DrawingDraftSummaryResponse[]>> List(long projectId, CancellationToken ct)
    {
        return Ok(await drafts.ListAsync(projectId, ct));
    }

    /// <summary>Reads a single complete drawing draft.</summary>
    [HttpGet("{draftId}")]
    public async Task<ActionResult<DrawingDraftResponse>> Get(long projectId, string draftId, CancellationToken ct)
    {
        var draft = await drafts.ReadAsync(projectId, draftId, ct);
        if (draft is null)
        {
            return Problem(statusCode: StatusCodes.Status404NotFound, detail: DrawingDraftService.DraftNotFoundMessage);
        }

        return Ok(draft);
    }

    /// <summary>Creates a draft in the project.</summary>
    [HttpPost]
    [RequestSizeLimit(512 * 1024)]
    public async Task<ActionResult<DrawingDraftResponse>> Create(
        long projectId, DrawingDraftRequest request, CancellationToken ct)
    {
        var draft = await drafts.CreateAsync(projectId, request, ct);
        return CreatedAtAction(nameof(Get), new { projectId, draftId = draft.DraftId }, draft);
    }

    /// <summary>Updates the drawing at the supplied revision.</summary>
    [HttpPut("{draftId}")]
    [RequestSizeLimit(512 * 1024)]
    public async Task<ActionResult<DrawingDraftResponse>> Update(
        long projectId, string draftId, DrawingDraftRequest request, CancellationToken ct)
    {
        return Ok(await drafts.UpdateAsync(projectId, draftId, request, ct));
    }

    /// <summary>Deletes the supplied revision of a draft.</summary>
    [HttpDelete("{draftId}")]
    public async Task<IActionResult> Delete(
        long projectId, string draftId, [FromQuery] int? revision, CancellationToken ct)
    {
        await drafts.DeleteAsync(projectId, draftId, revision, ct);
        return NoContent();
    }
}
