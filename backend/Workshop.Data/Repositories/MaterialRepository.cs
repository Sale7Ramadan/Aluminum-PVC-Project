// الهدف: تنفيذ عقد الكتالوج واستعلام المواد المستخدمة في التسعير.
// Purpose: Implement the material catalog contract and the lookup used by pricing.

using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Materials;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores catalog materials in PostgreSQL.</summary>
public sealed class MaterialRepository(WorkshopDbContext db) : IMaterialRepository
{
    private static readonly Expression<Func<Material, MaterialResponse>> MaterialFields =
        material => new MaterialResponse(material.Id, material.Name, material.Category, material.Unit,
            material.CostPrice, material.SellPrice, material.CalculationDivisor, material.IsActive, material.CreatedAt);

    /// <inheritdoc />
    public Task<bool> AnyAsync(CancellationToken ct) => db.Set<Material>().AnyAsync(ct);

    /// <inheritdoc />
    public Task<MaterialResponse[]> ListAsync(CancellationToken ct)
    {
        return db.Set<Material>()
            .AsNoTracking()
            .OrderBy(material => material.Name)
            .ThenBy(material => material.Id)
            .Select(MaterialFields)
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<MaterialResponse?> ReadAsync(long id, CancellationToken ct)
    {
        return db.Set<Material>()
            .AsNoTracking()
            .Where(material => material.Id == id)
            .Select(MaterialFields)
            .SingleOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public Task<Material?> FindAsync(long id, CancellationToken ct) =>
        db.Set<Material>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<long, MaterialPricingInput>> FindForPricingAsync(long[] ids, CancellationToken ct)
    {
        var query = db.Set<Material>()
            .AsNoTracking()
            .Where(material => ids.Contains(material.Id))
            .Select(material => new MaterialPricingInput(material.Id, material.Name, material.Unit,
                material.CostPrice, material.SellPrice, material.CalculationDivisor, material.IsActive));

        return await query.ToDictionaryAsync(input => input.Id, ct);
    }

    /// <inheritdoc />
    public void Add(Material material) => db.Add(material);

    /// <inheritdoc />
    public void Remove(Material material) => db.Remove(material);
}
