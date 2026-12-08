using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Projects;
using Workshop.Business.Entities;

namespace Workshop.Business;

#pragma warning disable CS1591

/// <summary>Coordinates project editing, price snapshots and payment recording.</summary>
public sealed class ProjectService(
    IProjectRepository repository, ICustomerRepository customers, IMaterialRepository materials,
    IWorkshopUnitOfWork work, PricingService pricing)
{
    public async Task<ProjectSummaryResponse[]> ListAsync(CancellationToken ct)
    {
        var projects = await repository.ListAsync(ct);
        return projects.Select(ToSummary).ToArray();
    }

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

    public async Task<ProjectDetailsResponse> CreateAsync(ProjectCreateRequest request, CancellationToken ct)
    {
        var project = await StageCreateAsync(request, ct);
        await work.SaveAsync(ct);
        return await DetailsAsync(project.Id, ct);
    }

    // The caller commits the staged project with its other pending changes.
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

    public async Task<ProjectDetailsResponse> UpdateAsync(long id, ProjectRequest request, CancellationToken ct)
    {
        var project = await RequireProjectAsync(id, ct);
        await ApplyProjectAsync(project, request, ct);
        await work.SaveAsync(ct);
        return await DetailsAsync(id, ct);
    }

    public async Task DeleteAsync(long id, CancellationToken ct)
    {
        repository.Remove(await RequireProjectAsync(id, ct));
        await work.SaveAsync(ct);
    }

    public async Task<ItemResponse> GetItemAsync(long projectId, long itemId, CancellationToken ct) =>
        pricing.Read(await RequireItemAsync(projectId, itemId, ct));

    public async Task<ItemResponse> PreviewAsync(long projectId, long? itemId, ItemRequest request, CancellationToken ct)
    {
        ProjectItem? existing = null;
        if (itemId.HasValue)
            existing = await RequireItemAsync(projectId, itemId.Value, ct);
        else
            await RequireProjectAsync(projectId, ct);

        return pricing.Calculate(request, await LoadMaterialsAsync(request.Materials, ct), existing);
    }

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

    public async Task DeleteItemAsync(long projectId, long itemId, CancellationToken ct)
    {
        repository.Remove(await RequireItemAsync(projectId, itemId, ct));
        await work.SaveAsync(ct);
    }

    public async Task<PaymentResponse> GetPaymentAsync(long projectId, long paymentId, CancellationToken ct) =>
        ToPayment(await RequirePaymentAsync(projectId, paymentId, ct));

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

    public async Task DeletePaymentAsync(long projectId, long paymentId, CancellationToken ct)
    {
        repository.Remove(await RequirePaymentAsync(projectId, paymentId, ct));
        await work.SaveAsync(ct);
    }

    private Task<IReadOnlyDictionary<long, MaterialPricingInput>> LoadMaterialsAsync(
        IEnumerable<MaterialSelectionRequest> selections, CancellationToken ct)
    {
        var materialIds = selections.Where(selection => selection is not null)
            .Select(selection => selection.MaterialId)
            .Distinct()
            .ToArray();

        return materials.FindForPricingAsync(materialIds, ct);
    }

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

    private ProjectSummaryResponse ToSummary(ProjectReadModel project)
    {
        var totals = pricing.Summarize(project.ProjectProfitType, project.ProjectProfitValue, project.DiscountAmount,
            project.Cost, project.BaseSell, project.ItemTotal, project.Paid);

        return new ProjectSummaryResponse(project.Id, project.CustomerId, project.CustomerName, project.Title,
            project.Status, project.Currency, project.ExchangeRate, project.SecondaryCurrency, project.ProjectProfitType,
            project.ProjectProfitValue, project.DiscountAmount, project.Notes, project.CreatedAt, project.ItemCount, totals);
    }

    private static ProjectSummaryResponse ToSummary(Project project, int itemCount, ProjectTotalsResponse totals) =>
        new(project.Id, project.CustomerId, project.Customer.Name, project.Title, project.Status, project.Currency,
            project.ExchangeRate, project.SecondaryCurrency, project.ProjectProfitType, project.ProjectProfitValue,
            project.DiscountAmount, project.Notes, project.CreatedAt, itemCount, totals);
}
