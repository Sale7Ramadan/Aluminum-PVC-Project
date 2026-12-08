using Microsoft.AspNetCore.Mvc;
using Workshop.Business.DTO.Requests;
using Workshop.Business.DTO.Responses;
using Workshop.Business;

namespace Workshop.Api.Controllers;

/// <summary>Manages customer contact records.</summary>
/// <param name="service">Application service for this resource.</param>
[ApiController]
[Route("api/[controller]")]
[Produces("application/json")]
public sealed class CustomersController(CatalogService service) : ControllerBase
{
    /// <summary>List customers</summary>
    /// <remarks>Returns all customers in name order.</remarks>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet]
    [ProducesResponseType<CustomerDto[]>(200)]
    public async Task<ActionResult<CustomerDto[]>> List(CancellationToken ct) =>
        Ok(await service.ListCustomersAsync(ct));

    /// <summary>Get a customer</summary>
    /// <remarks>Returns a saved customer identified by its ID.</remarks>
    /// <param name="id">Customer identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet("{id:long}")]
    [ProducesResponseType<CustomerDto>(200)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<CustomerDto>> Get(long id, CancellationToken ct) =>
        Ok(await service.GetCustomerAsync(id, ct));

    /// <summary>Create a customer</summary>
    /// <remarks>Stores the name and optional contact information and notes.</remarks>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The created resource and its location.</returns>
    [HttpPost]
    [ProducesResponseType<CustomerDto>(201)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<CustomerDto>> Create(CustomerRequest request, CancellationToken ct)
    {
        var entry = await service.CreateCustomerAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id = entry.Id }, entry);
    }

    /// <summary>Update a customer</summary>
    /// <remarks>Updates contact details for the customer and the name displayed on related projects.</remarks>
    /// <param name="id">Customer identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPut("{id:long}")]
    [ProducesResponseType<CustomerDto>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<CustomerDto>> Update(long id, CustomerRequest request, CancellationToken ct) =>
        Ok(await service.UpdateCustomerAsync(id, request, ct));

    /// <summary>Delete a customer</summary>
    /// <remarks>Removes an unreferenced customer. Returns 409 when existing workshop records reference it.</remarks>
    /// <param name="id">Customer identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A response confirming deletion.</returns>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(204)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await service.DeleteCustomerAsync(id, ct);
        return NoContent();
    }
}
