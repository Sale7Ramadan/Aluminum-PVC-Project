using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Projects;
using Workshop.Data;

namespace Workshop.Business;

/// <summary>Coordinates project editing, price snapshots and payment recording.</summary>
/// <param name="repository">Project, item and payment persistence.</param>
/// <param name="customers">Finds the customer for a project.</param>
/// <param name="materials">Supplies catalog materials for pricing.</param>
/// <param name="work">Commits staged changes for the current use case.</param>
/// <param name="pricing">Shared calculation engine for previews and saves.</param>
public sealed class ProjectService(
    IProjectRepository repository, ICustomerRepository customers, IMaterialRepository materials,
    IWorkshopUnitOfWork work, PricingService pricing)
{
    /// <summary>Lists projects with their latest financial and payment totals.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Project summaries ordered newest first.</returns>
    public async Task<ProjectSummaryResponse[]> ListAsync(CancellationToken ct) =>
        (await repository.ListAsync(ct)).Select(x => ToSummary(x.Project, x.ItemCount,
            pricing.Summarize(x.Project, x.Cost, x.BaseSell, x.ItemTotal, x.Paid))).ToArray();

    /// <summary>Reads a job with all its material lines and payments.</summary>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Project details from a consistent read.</returns>
    public async Task<ProjectDetailsResponse> DetailsAsync(long id, CancellationToken ct)
    {
        var project = await repository.DetailsAsync(id, ct)
            ?? throw new MissingResourceException("المشروع غير موجود.");
        var totals = pricing.Summarize(project, project.Items.Sum(x => x.UnitCostTotal * x.Quantity),
            project.Items.Sum(x => x.UnitBaseSellTotal * x.Quantity),
            project.Items.Sum(x => x.UnitFinalPrice * x.Quantity), project.Payments.Sum(x => x.Amount));
        return new ProjectDetailsResponse(ToSummary(project, project.Items.Count, totals),
            project.Items.Select(pricing.Read).ToArray(), project.Payments.Select(ToPayment).ToArray());
    }

    /// <summary>Creates a project and optionally saves its initial calculated items in one transaction.</summary>
    /// <param name="request">Project settings and optional initial item designs.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The complete new project with calculated totals.</returns>
    public async Task<ProjectDetailsResponse> CreateAsync(ProjectCreateRequest request, CancellationToken ct)
    {
        var project = await StageCreateAsync(request, ct);
        await work.SaveAsync(ct);
        return await DetailsAsync(project.Id, ct);
    }

    /// <summary>Prepares a new project and its calculated items for the caller's unit of work.</summary>
    /// <param name="request">Project settings and optional initial designs.</param>
    /// <param name="ct">Operation cancellation token.</param>
    /// <returns>The tracked project ready to save.</returns>
    internal async Task<Project> StageCreateAsync(ProjectCreateRequest request, CancellationToken ct)
    {
        var project = new Project();
        await ApplyProjectAsync(project, request, ct);
        if (request.Items.Any(x => x is null))
            throw new InvalidWorkshopRequestException("أرسل بيانات كل قطعة ضمن المشروع.");

        if (request.Items.Length > 0)
        {
            var materials = await LoadMaterialsAsync(request.Items.SelectMany(x => x.Materials), ct);
            foreach (var input in request.Items)
            {
                var item = new ProjectItem();
                ApplyItem(item, pricing.Calculate(input, materials, null));
                project.Items.Add(item);
            }
        }
        repository.Add(project);
        return project;
    }

    /// <summary>Updates project metadata and quote-wide adjustments.</summary>
    /// <param name="id">Project identifier.</param>
    /// <param name="request">Validated project settings.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The updated project and recalculated totals.</returns>
    public async Task<ProjectDetailsResponse> UpdateAsync(long id, ProjectRequest request, CancellationToken ct)
    {
        var project = await RequireProjectAsync(id, ct);
        await ApplyProjectAsync(project, request, ct);
        await work.SaveAsync(ct);
        return await DetailsAsync(id, ct);
    }

    /// <summary>Deletes a job and its dependent items, material snapshots, and payments.</summary>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after deletion.</returns>
    public async Task DeleteAsync(long id, CancellationToken ct)
    {
        repository.Remove(await RequireProjectAsync(id, ct));
        await work.SaveAsync(ct);
    }

    /// <summary>Returns a project's stored item and price snapshots.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="itemId">Item identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The saved item and its material breakdown.</returns>
    public async Task<ItemResponse> GetItemAsync(long projectId, long itemId, CancellationToken ct) =>
        pricing.Read(await RequireItemAsync(projectId, itemId, ct));

    /// <summary>Calculates a proposed new or edited item without saving any data.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="itemId">Saved item identifier when previewing edits.</param>
    /// <param name="request">Proposed item definition.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Calculated prices and snapshot breakdown.</returns>
    public async Task<ItemResponse> PreviewAsync(long projectId, long? itemId, ItemRequest request, CancellationToken ct)
    {
        ProjectItem? existing = null;
        if (itemId.HasValue)
            existing = await RequireItemAsync(projectId, itemId.Value, ct);
        else
            await RequireProjectAsync(projectId, ct);

        return pricing.Calculate(request, await LoadMaterialsAsync(request.Materials, ct), existing);
    }

    /// <summary>Calculates and saves a new item or updates its existing design.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="itemId">Saved item identifier, or null for a new item.</param>
    /// <param name="request">Validated item definition.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The saved item and calculated material breakdown.</returns>
    public async Task<ItemResponse> SaveItemAsync(long projectId, long? itemId, ItemRequest request, CancellationToken ct)
    {
        ProjectItem? existing = null;
        if (itemId.HasValue)
            existing = await RequireItemAsync(projectId, itemId.Value, ct);
        else
            await RequireProjectAsync(projectId, ct);

        var quote = pricing.Calculate(request, await LoadMaterialsAsync(request.Materials, ct), existing);
        var item = existing ?? new ProjectItem { ProjectId = projectId };
        ApplyItem(item, quote);
        if (existing is null)
            repository.Add(item);

        await work.SaveAsync(ct);
        return quote with { Id = item.Id };
    }

    /// <summary>Deletes one priced item and its material lines from a project.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="itemId">Item identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after deletion.</returns>
    public async Task DeleteItemAsync(long projectId, long itemId, CancellationToken ct)
    {
        repository.Remove(await RequireItemAsync(projectId, itemId, ct));
        await work.SaveAsync(ct);
    }

    /// <summary>Reads a single payment scoped to its project.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="paymentId">Payment identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The recorded payment.</returns>
    public async Task<PaymentResponse> GetPaymentAsync(long projectId, long paymentId, CancellationToken ct) =>
        ToPayment(await RequirePaymentAsync(projectId, paymentId, ct));

    /// <summary>Creates or corrects a payment credited to a project.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="paymentId">Existing payment identifier, or null for a new payment.</param>
    /// <param name="request">Amount, calendar date and optional note.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The persisted payment in USD.</returns>
    public async Task<PaymentResponse> SavePaymentAsync(long projectId, long? paymentId, PaymentRequest request, CancellationToken ct)
    {
        if (request.PaymentDate == default)
            throw new InvalidWorkshopRequestException("أدخل تاريخ الدفعة.");

        Payment payment;
        if (paymentId.HasValue)
        {
            payment = await RequirePaymentAsync(projectId, paymentId.Value, ct);
        }
        else
        {
            await RequireProjectAsync(projectId, ct);
            payment = new Payment { ProjectId = projectId };
            repository.Add(payment);
        }
        payment.Amount = request.Amount;
        payment.PaymentDate = request.PaymentDate;
        payment.Note = request.Note?.Trim();
        await work.SaveAsync(ct);
        return ToPayment(payment);
    }

    /// <summary>Removes a recorded payment from the project's balance.</summary>
    /// <param name="projectId">Owning project identifier.</param>
    /// <param name="paymentId">Payment identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after deletion.</returns>
    public async Task DeletePaymentAsync(long projectId, long paymentId, CancellationToken ct)
    {
        repository.Remove(await RequirePaymentAsync(projectId, paymentId, ct));
        await work.SaveAsync(ct);
    }

    private Task<IReadOnlyDictionary<long, Material>> LoadMaterialsAsync(
        IEnumerable<MaterialSelectionRequest> selections, CancellationToken ct) =>
        materials.FindByIdsAsync(selections.Where(x => x is not null).Select(x => x.MaterialId).Distinct().ToArray(), ct);

    private async Task ApplyProjectAsync(Project project, ProjectRequest request, CancellationToken ct)
    {
        project.Customer = await customers.FindAsync(request.CustomerId, ct)
            ?? throw new InvalidWorkshopRequestException("اختر زبوناً موجوداً للمشروع.");
        project.CustomerId = request.CustomerId;
        project.Title = request.Title.Trim();
        project.Status = request.Status;
        project.Currency = request.Currency;
        project.ExchangeRate = request.ExchangeRate;
        project.SecondaryCurrency = string.IsNullOrWhiteSpace(request.SecondaryCurrency) ? null : request.SecondaryCurrency;
        project.ProjectProfitType = request.ProjectProfitType;
        project.ProjectProfitValue = request.ProjectProfitType == "none" ? 0m : request.ProjectProfitValue;
        project.DiscountAmount = request.DiscountAmount;
        project.Notes = request.Notes?.Trim();
    }

    private void ApplyItem(ProjectItem item, ItemResponse quote)
    {
        item.ItemName = quote.ItemName;
        item.Quantity = quote.Quantity;
        item.WidthCm = quote.WidthCm;
        item.HeightCm = quote.HeightCm;
        item.LayoutJson = pricing.SerializeLayout(quote);
        item.UnitCostTotal = quote.UnitCostTotal;
        item.UnitBaseSellTotal = quote.UnitBaseSellTotal;
        item.ItemProfitType = quote.ItemProfitType;
        item.ItemProfitValue = quote.ItemProfitValue;
        item.UnitFinalPrice = quote.UnitFinalPrice;

        var existing = item.Materials.ToDictionary(x => x.MaterialId);
        var retained = quote.Materials.Select(x => x.MaterialId).ToHashSet();
        item.Materials.RemoveAll(x => !retained.Contains(x.MaterialId));
        foreach (var material in quote.Materials)
        {
            if (!existing.TryGetValue(material.MaterialId, out var line))
            {
                line = new ProjectItemMaterial { MaterialId = material.MaterialId };
                item.Materials.Add(line);
            }
            line.CalculatedQuantity = material.CalculatedQuantity;
            line.CostPriceSnapshot = material.CostPriceSnapshot;
            line.SellPriceSnapshot = material.SellPriceSnapshot;
            line.SubtotalCost = material.SubtotalCost;
            line.SubtotalSell = material.SubtotalSell;
        }
    }

    private async Task<Project> RequireProjectAsync(long id, CancellationToken ct) =>
        await repository.FindAsync(id, ct) ?? throw new MissingResourceException("المشروع غير موجود.");

    private async Task<ProjectItem> RequireItemAsync(long projectId, long itemId, CancellationToken ct) =>
        await repository.ItemAsync(projectId, itemId, ct) ?? throw new MissingResourceException("القطعة غير موجودة في هذا المشروع.");

    private async Task<Payment> RequirePaymentAsync(long projectId, long paymentId, CancellationToken ct) =>
        await repository.PaymentAsync(projectId, paymentId, ct) ?? throw new MissingResourceException("الدفعة غير موجودة في هذا المشروع.");

    private static PaymentResponse ToPayment(Payment x) => new(x.Id, x.Amount, x.PaymentDate, x.Note);

    private static ProjectSummaryResponse ToSummary(Project project, int itemCount, ProjectTotalsResponse totals) =>
        new(project.Id, project.CustomerId, project.Customer.Name, project.Title, project.Status, project.Currency,
            project.ExchangeRate, project.SecondaryCurrency, project.ProjectProfitType, project.ProjectProfitValue,
            project.DiscountAmount, project.Notes, project.CreatedAt, itemCount, totals);
}
