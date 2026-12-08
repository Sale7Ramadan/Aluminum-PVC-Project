using Microsoft.AspNetCore.Mvc;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Projects;
using Workshop.Business;

namespace Workshop.Api.Controllers;

/// <summary>Manages workshop projects, estimates and payments.</summary>
/// <param name="service">Application service for this resource.</param>
[ApiController]
[Route("api/[controller]")]
[Produces("application/json")]
public sealed class ProjectsController(ProjectService service) : ControllerBase
{
    /// <summary>List projects</summary>
    /// <remarks>Returns project stages, customer names, cost, quote, profit, paid total, and outstanding balance.</remarks>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet]
    [ProducesResponseType<ProjectSummaryResponse[]>(200)]
    public async Task<ActionResult<ProjectSummaryResponse[]>> List(CancellationToken ct) =>
        Ok(await service.ListAsync(ct));

    /// <summary>Get project details</summary>
    /// <remarks>Returns a project and its full item and payment history with up-to-date totals.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet("{id:long}")]
    [ProducesResponseType<ProjectDetailsResponse>(200)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<ProjectDetailsResponse>> Get(long id, CancellationToken ct) =>
        Ok(await service.DetailsAsync(id, ct));

    /// <summary>Create a project</summary>
    /// <remarks>Creates a USD project for an existing customer. Initial item designs may be included and are calculated and saved atomically.</remarks>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The created resource and its location.</returns>
    [HttpPost]
    [ProducesResponseType<ProjectDetailsResponse>(201)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<ProjectDetailsResponse>> Create(ProjectCreateRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id = result.Project.Id }, result);
    }

    /// <summary>Update a project</summary>
    /// <remarks>Saves the job stage, details and project-wide markup or discount. Material snapshots are used to compute new totals.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPut("{id:long}")]
    [ProducesResponseType<ProjectDetailsResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<ProjectDetailsResponse>> Update(long id, ProjectRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    /// <summary>Delete a project</summary>
    /// <remarks>Permanently removes the project and all of its item, material snapshot and payment rows.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A response confirming deletion.</returns>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(204)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }

    /// <summary>Get a priced item</summary>
    /// <remarks>Returns saved geometry, copied quantities, material snapshots, and pricing for the selected project item.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="itemId">Item identifier scoped to the project.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet("{id:long}/items/{itemId:long}")]
    [ProducesResponseType<ItemResponse>(200)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<ItemResponse>> GetItem(long id, long itemId, CancellationToken ct) =>
        Ok(await service.GetItemAsync(id, itemId, ct));

    /// <summary>Preview a new item</summary>
    /// <remarks>Calculates a proposed item from its dimensions, divisions and live catalog prices without saving. Divider positions are percentages from the left or top.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPost("{id:long}/items/preview")]
    [ProducesResponseType<ItemResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<ItemResponse>> PreviewNewItem(long id, ItemRequest request, CancellationToken ct) =>
        Ok(await service.PreviewAsync(id, null, request, ct));

    /// <summary>Preview edits to an item</summary>
    /// <remarks>Calculates a revised item without saving. Existing material selections keep their snapshotted prices and divisor. Newly selected materials use the current catalog.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="itemId">Item identifier scoped to the project.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPost("{id:long}/items/{itemId:long}/preview")]
    [ProducesResponseType<ItemResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<ItemResponse>> PreviewItem(long id, long itemId, ItemRequest request, CancellationToken ct) =>
        Ok(await service.PreviewAsync(id, itemId, request, ct));

    /// <summary>Add a priced item</summary>
    /// <remarks>Computes material use and captures current prices before saving the new design to the project.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The created resource and its location.</returns>
    [HttpPost("{id:long}/items")]
    [ProducesResponseType<ItemResponse>(201)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<ItemResponse>> CreateItem(long id, ItemRequest request, CancellationToken ct)
    {
        var item = await service.SaveItemAsync(id, null, request, ct);
        return CreatedAtAction(nameof(GetItem), new { id, itemId = item.Id }, item);
    }

    /// <summary>Update a priced item</summary>
    /// <remarks>Recalculates quantity and item price using existing snapshots for retained materials and current prices for newly selected ones.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="itemId">Item identifier scoped to the project.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPut("{id:long}/items/{itemId:long}")]
    [ProducesResponseType<ItemResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<ItemResponse>> UpdateItem(long id, long itemId, ItemRequest request, CancellationToken ct) =>
        Ok(await service.SaveItemAsync(id, itemId, request, ct));

    /// <summary>Remove a priced item</summary>
    /// <remarks>Deletes an item and its material rows. Future project totals reflect the change.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="itemId">Item identifier scoped to the project.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A response confirming deletion.</returns>
    [HttpDelete("{id:long}/items/{itemId:long}")]
    [ProducesResponseType(204)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<IActionResult> DeleteItem(long id, long itemId, CancellationToken ct)
    {
        await service.DeleteItemAsync(id, itemId, ct);
        return NoContent();
    }

    /// <summary>Get a payment</summary>
    /// <remarks>Returns the amount, date and note of a payment owned by this project.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="paymentId">Payment identifier scoped to the project.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpGet("{id:long}/payments/{paymentId:long}")]
    [ProducesResponseType<PaymentResponse>(200)]
    [ProducesResponseType<ProblemDetails>(404)]
    public async Task<ActionResult<PaymentResponse>> GetPayment(long id, long paymentId, CancellationToken ct) =>
        Ok(await service.GetPaymentAsync(id, paymentId, ct));

    /// <summary>Record a payment</summary>
    /// <remarks>Credits a positive USD amount to the project. A negative remaining balance represents an overpayment.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The created resource and its location.</returns>
    [HttpPost("{id:long}/payments")]
    [ProducesResponseType<PaymentResponse>(201)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<PaymentResponse>> CreatePayment(long id, PaymentRequest request, CancellationToken ct)
    {
        var payment = await service.SavePaymentAsync(id, null, request, ct);
        return CreatedAtAction(nameof(GetPayment), new { id, paymentId = payment.Id }, payment);
    }

    /// <summary>Correct a payment</summary>
    /// <remarks>Replaces the amount, date or note of an existing payment within the project.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="paymentId">Payment identifier scoped to the project.</param>
    /// <param name="request">Request body with the values to validate and apply.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested operation result.</returns>
    [HttpPut("{id:long}/payments/{paymentId:long}")]
    [ProducesResponseType<PaymentResponse>(200)]
    [ProducesResponseType<ValidationProblemDetails>(400)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<ActionResult<PaymentResponse>> UpdatePayment(long id, long paymentId, PaymentRequest request, CancellationToken ct) =>
        Ok(await service.SavePaymentAsync(id, paymentId, request, ct));

    /// <summary>Remove a payment</summary>
    /// <remarks>Removes an existing payment and updates the outstanding balance on subsequent project reads.</remarks>
    /// <param name="id">Project identifier.</param>
    /// <param name="paymentId">Payment identifier scoped to the project.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A response confirming deletion.</returns>
    [HttpDelete("{id:long}/payments/{paymentId:long}")]
    [ProducesResponseType(204)]
    [ProducesResponseType<ProblemDetails>(404)]
    [ProducesResponseType<ProblemDetails>(409)]
    public async Task<IActionResult> DeletePayment(long id, long paymentId, CancellationToken ct)
    {
        await service.DeletePaymentAsync(id, paymentId, ct);
        return NoContent();
    }
}
