using Microsoft.AspNetCore.Mvc;
using Workshop.Business.DTO.Materials;
using Workshop.Business;

namespace Workshop.Api.Controllers;

/// <summary>Manages material prices and availability.</summary>
/// <param name="service">Application service for this resource.</param>
[ApiController]
[Route("api/[controller]")]
[Produces("application/json")]
public sealed class MaterialsController(CatalogService service) : ControllerBase
{
    /// <summary>List materials</summary>
    /// <remarks>Returns all materials in name order.</remarks>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet]
    [ProducesResponseType<MaterialResponse[]>(200)]
    public async Task<ActionResult<MaterialResponse[]>> List(CancellationToken ct) =>
        Ok(await service.ListMaterialsAsync(ct));

    /// <summary>Get a material</summary>
    /// <remarks>Returns a saved material identified by its ID.</remarks>
    /// <param name="id">Material identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet("{id:long}")]
    [ProducesResponseType<MaterialResponse>(200)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<MaterialResponse>> Get(long id, CancellationToken ct) =>
        Ok(await service.GetMaterialAsync(id, ct));

    /// <summary>Create a material</summary>
    /// <remarks>Stores buying and selling prices in USD, a pricing unit and a positive calculation divisor.</remarks>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The created resource and its location.</returns>
    [HttpPost]
    [ProducesResponseType<MaterialResponse>(201)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<MaterialResponse>> Create(MaterialRequest request, CancellationToken ct)
    {
        var entry = await service.CreateMaterialAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id = entry.Id }, entry);
    }

    /// <summary>Update a material</summary>
    /// <remarks>Updates the catalog prices and measurement settings used for new material selections.</remarks>
    /// <param name="id">Material identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPut("{id:long}")]
    [ProducesResponseType<MaterialResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<MaterialResponse>> Update(long id, MaterialRequest request, CancellationToken ct) =>
        Ok(await service.UpdateMaterialAsync(id, request, ct));

    /// <summary>Delete a material</summary>
    /// <remarks>Removes an unreferenced material. Returns 409 when existing workshop records reference it.</remarks>
    /// <param name="id">Material identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A response confirming deletion.</returns>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(204)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await service.DeleteMaterialAsync(id, ct);
        return NoContent();
    }

    /// <summary>Change material availability</summary>
    /// <remarks>Enables or disables new selections of a material. Existing item snapshots can still be recalculated.</remarks>
    /// <param name="id">Material identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPatch("{id:long}/status")]
    [ProducesResponseType<MaterialResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<MaterialResponse>> SetStatus(long id, MaterialStatusRequest request, CancellationToken ct) =>
        Ok(await service.SetMaterialStatusAsync(id, request, ct));
}
