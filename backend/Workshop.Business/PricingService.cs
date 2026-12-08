using System.Text.Json;
using Workshop.Business.DTO.Projects;
using Workshop.Business.DTO.Requests;
using Workshop.Business.DTO.Responses;
using Workshop.Business.DTO.Shared;
using Workshop.Data;

namespace Workshop.Business;

/// <summary>Calculates material consumption, snapshots, quotes, and outstanding balances.</summary>
/// <remarks>Preview and persistence use the same decimal arithmetic and rounding rules.</remarks>
public sealed class PricingService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed record MaterialRule(long MaterialId, string Usage, decimal Multiplier, string Unit, decimal CalculationDivisor);
    private sealed record SavedLayout(decimal[] VerticalDividers, decimal[] HorizontalDividers, MaterialRule[] MaterialRules)
    {
        public LayoutDto Geometry() => new() { VerticalDividers = VerticalDividers, HorizontalDividers = HorizontalDividers };
    }

    /// <summary>Prices an item using existing snapshots and current prices for newly selected materials.</summary>
    /// <param name="request">Dimensions, divider coordinates, markups and material selections.</param>
    /// <param name="catalog">Current material rows for the requested identifiers.</param>
    /// <param name="existing">Saved item being edited, when applicable.</param>
    /// <returns>Calculated quantities and unit prices without modifying tracked entities.</returns>
    public ItemDto Calculate(ItemRequest request, IReadOnlyDictionary<long, Material> catalog, ProjectItem? existing)
    {
        decimal[] vertical = ValidateDividers(request.LayoutJson.VerticalDividers);
        decimal[] horizontal = ValidateDividers(request.LayoutJson.HorizontalDividers);
        if (request.Materials.Any(x => x is null) ||
            request.Materials.Select(x => x.MaterialId).Distinct().Count() != request.Materials.Length)
        {
            throw new InvalidWorkshopRequestException("اختر كل مادة مرة واحدة واستخدم المضاعف عند تكرارها.");
        }

        var oldLines = existing?.Materials.ToDictionary(x => x.MaterialId) ?? [];
        var oldRules = existing is null
            ? new Dictionary<long, MaterialRule>()
            : ReadLayout(existing).MaterialRules.ToDictionary(x => x.MaterialId);

        // Convert centimeters first. Dividers run the full width or height, and glass uses the gross pane area.
        decimal width = request.WidthCm / 100m;
        decimal height = request.HeightCm / 100m;
        var measurements = new Dictionary<string, (string Unit, decimal Quantity)>
        {
            ["perimeter"] = ("meter", 2m * (width + height)),
            ["vertical_dividers"] = ("meter", vertical.Length * height),
            ["horizontal_dividers"] = ("meter", horizontal.Length * width),
            ["all_dividers"] = ("meter", vertical.Length * height + horizontal.Length * width),
            ["area"] = ("sqm", width * height),
            ["piece"] = ("piece", 1m),
            ["panels"] = ("piece", (vertical.Length + 1) * (horizontal.Length + 1))
        };
        var lines = new List<MaterialLineDto>();
        foreach (var selection in request.Materials)
        {
            if (!catalog.TryGetValue(selection.MaterialId, out var material))
                throw new InvalidWorkshopRequestException("إحدى المواد المختارة غير موجودة.");

            oldLines.TryGetValue(selection.MaterialId, out var oldLine);
            oldRules.TryGetValue(selection.MaterialId, out var oldRule);
            if (oldLine is null && !material.IsActive)
                throw new InvalidWorkshopRequestException($"المادة «{material.Name}» معطّلة. اختر مادة مفعّلة.");

            // Retained catalog selections keep their original unit, divisor and prices even after catalog edits.
            string unit = oldRule?.Unit ?? material.Unit;
            decimal divisor = oldRule?.CalculationDivisor ?? material.CalculationDivisor;
            decimal costPrice = oldLine?.CostPriceSnapshot ?? material.CostPrice;
            decimal sellPrice = oldLine?.SellPriceSnapshot ?? material.SellPrice;

            if (!measurements.TryGetValue(selection.Usage, out var measure) || measure.Unit != unit)
                throw new InvalidWorkshopRequestException($"طريقة القياس لا تناسب وحدة المادة «{material.Name}».");
            if (measure.Quantity == 0)
                throw new InvalidWorkshopRequestException($"أضف التقسيم المطلوب لحساب مادة «{material.Name}».");

            // Consumption and material subtotals describe the whole line. Unit amounts below divide by copy count.
            decimal measured = measure.Quantity * selection.Multiplier * request.Quantity / divisor;
            decimal quantity = decimal.Round(measured, 6, MidpointRounding.AwayFromZero);
            if (quantity == 0)
                throw new InvalidWorkshopRequestException($"كمية «{material.Name}» أصغر من دقة القياس المدعومة.");

            lines.Add(new MaterialLineDto(material.Id, material.Name, unit, selection.Usage, selection.Multiplier, divisor,
                quantity, costPrice, sellPrice, Money(quantity * costPrice), Money(quantity * sellPrice)));
        }

        decimal unitCost = Money(lines.Sum(x => x.SubtotalCost) / request.Quantity);
        decimal baseSell = Money(lines.Sum(x => x.SubtotalSell) / request.Quantity);
        decimal markupValue = request.ItemProfitType == "none" ? 0 : request.ItemProfitValue;
        decimal final = baseSell + Markup(baseSell, request.ItemProfitType, markupValue);
        var layout = new LayoutDto { VerticalDividers = vertical, HorizontalDividers = horizontal };
        return new ItemDto(existing?.Id ?? 0, request.ItemName.Trim(), request.Quantity, request.WidthCm, request.HeightCm,
            layout, request.ItemProfitType, markupValue, unitCost, baseSell, final, final - unitCost,
            final * request.Quantity, lines);
    }

    /// <summary>Restores a saved item view using persisted values and measurement snapshots.</summary>
    /// <param name="item">Stored item with its material lines and current catalog names.</param>
    /// <returns>Item geometry, exact saved prices, and material breakdown.</returns>
    public ItemDto Read(ProjectItem item)
    {
        var layout = ReadLayout(item);
        var materials = item.Materials.ToDictionary(x => x.MaterialId);
        var lines = layout.MaterialRules.Select(rule =>
        {
            var line = materials[rule.MaterialId];
            return new MaterialLineDto(rule.MaterialId, line.Material.Name, rule.Unit, rule.Usage, rule.Multiplier,
                rule.CalculationDivisor, line.CalculatedQuantity, line.CostPriceSnapshot, line.SellPriceSnapshot,
                line.SubtotalCost, line.SubtotalSell);
        }).ToArray();
        return new ItemDto(item.Id, item.ItemName, item.Quantity, item.WidthCm, item.HeightCm, layout.Geometry(),
            item.ItemProfitType, item.ItemProfitValue, item.UnitCostTotal, item.UnitBaseSellTotal, item.UnitFinalPrice,
            item.UnitFinalPrice - item.UnitCostTotal, item.UnitFinalPrice * item.Quantity, lines);
    }

    /// <summary>Serializes the item geometry and the measurement rules required for future edits.</summary>
    /// <param name="item">Calculated item and material rules.</param>
    /// <returns>JSON persisted in project_items.layout_json as JSONB.</returns>
    public JsonElement SerializeLayout(ItemDto item) =>
        JsonSerializer.SerializeToElement(new SavedLayout(item.LayoutJson.VerticalDividers, item.LayoutJson.HorizontalDividers,
            item.Materials.Select(x => new MaterialRule(x.MaterialId, x.Usage, x.Multiplier, x.Unit, x.CalculationDivisor)).ToArray()),
            JsonOptions);

    /// <summary>Calculates project markup, effective discount, profit, and unpaid balance.</summary>
    /// <param name="project">Project settings including markup and discount.</param>
    /// <param name="cost">Sum of item unit costs times their quantities.</param>
    /// <param name="baseSell">Sum of item base selling prices times their quantities.</param>
    /// <param name="itemTotal">Sum of item final prices times their quantities.</param>
    /// <param name="paid">Total recorded payments.</param>
    /// <returns>Project figures expressed in its primary currency.</returns>
    public ProjectTotalsResponse Summarize(Project project, decimal cost, decimal baseSell, decimal itemTotal, decimal paid)
    {
        decimal markup = Markup(itemTotal, project.ProjectProfitType, project.ProjectProfitValue);
        decimal gross = itemTotal + markup;

        // Cap the discount at the available quote. A negative balance indicates an overpayment.
        decimal discount = Math.Min(gross, project.DiscountAmount);
        decimal final = gross - discount;
        return new ProjectTotalsResponse(cost, baseSell, itemTotal, markup, discount, final, final - cost, paid, final - paid);
    }

    private static SavedLayout ReadLayout(ProjectItem item) =>
        item.LayoutJson.Deserialize<SavedLayout>(JsonOptions)
        ?? throw new InvalidOperationException("Stored item geometry is missing.");

    private static decimal[] ValidateDividers(decimal[] positions)
    {
        if (positions.Any(x => x <= 0 || x >= 100 || decimal.Round(x, 2) != x) ||
            positions.Distinct().Count() != positions.Length)
        {
            throw new InvalidWorkshopRequestException("استخدم نسب تقسيم مختلفة بين 0 و100، وبحد أقصى منزلتين عشريتين.");
        }
        return positions.Order().ToArray();
    }

    private static decimal Markup(decimal basis, string type, decimal value) => type switch
    {
        "percent" => Money(basis * value / 100m),
        "fixed" => Money(value),
        _ => 0m
    };

    private static decimal Money(decimal value) => decimal.Round(value, 2, MidpointRounding.AwayFromZero);
}
