using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Materials;
using Workshop.Business.Entities;

namespace Workshop.Business;

#pragma warning disable CS1591

/// <summary>Manages the current material catalog.</summary>
public sealed class CatalogService(IMaterialRepository materials, IWorkshopUnitOfWork work)
{
    private const string MaterialNotFound = "المادة غير موجودة.";

    public Task<MaterialResponse[]> ListMaterialsAsync(CancellationToken ct) => materials.ListAsync(ct);

    public async Task<MaterialResponse> GetMaterialAsync(long id, CancellationToken ct)
    {
        return await materials.ReadAsync(id, ct) ?? throw new MissingResourceException(MaterialNotFound);
    }

    public async Task<MaterialResponse> CreateMaterialAsync(MaterialRequest request, CancellationToken ct)
    {
        var entry = new Material();
        Apply(entry, request);
        materials.Add(entry);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    public async Task<MaterialResponse> UpdateMaterialAsync(long id, MaterialRequest request, CancellationToken ct)
    {
        var entry = await RequireMaterialAsync(id, ct);
        Apply(entry, request);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    public async Task DeleteMaterialAsync(long id, CancellationToken ct)
    {
        materials.Remove(await RequireMaterialAsync(id, ct));
        await work.SaveAsync(ct);
    }

    private async Task<Material> RequireMaterialAsync(long id, CancellationToken ct) =>
        await materials.FindAsync(id, ct) ?? throw new MissingResourceException(MaterialNotFound);

    private static void Apply(Material entry, MaterialRequest request)
    {
        entry.Name = request.Name.Trim();
        entry.Category = request.Category;
        entry.Unit = request.Unit;
        entry.CostPrice = request.CostPrice;
        entry.SellPrice = request.SellPrice;
        entry.CalculationDivisor = request.CalculationDivisor;
        entry.IsActive = request.IsActive;
    }

    private static MaterialResponse ToDto(Material entry) =>
        new(entry.Id, entry.Name, entry.Category, entry.Unit, entry.CostPrice,
            entry.SellPrice, entry.CalculationDivisor, entry.IsActive, entry.CreatedAt);

    public async Task<MaterialResponse> SetMaterialStatusAsync(long id, MaterialStatusRequest request, CancellationToken ct)
    {
        var material = await RequireMaterialAsync(id, ct);
        material.IsActive = request.IsActive;
        await work.SaveAsync(ct);
        return ToDto(material);
    }
}
