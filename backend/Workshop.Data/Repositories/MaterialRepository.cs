// الهدف: تنفيذ عقد الكتالوج واستعلام المواد المستخدمة في التسعير.
// Purpose: Implement the material catalog contract and the lookup used by pricing.

using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores catalog materials in PostgreSQL.</summary>
public sealed class MaterialRepository(WorkshopDbContext db) : IMaterialRepository
{
    /// <inheritdoc />
    public Task<bool> AnyAsync(CancellationToken ct) => db.Set<Material>().AnyAsync(ct);

    /// <inheritdoc />
    public async Task<IReadOnlyList<Material>> ListAsync(CancellationToken ct) =>
        await db.Set<Material>().AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id).ToListAsync(ct);

    /// <inheritdoc />
    public Task<Material?> FindAsync(long id, CancellationToken ct) =>
        db.Set<Material>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<long, Material>> FindByIdsAsync(long[] ids, CancellationToken ct) =>
        await db.Set<Material>().AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);

    /// <inheritdoc />
    public void Add(Material material) => db.Add(material);

    /// <inheritdoc />
    public void Remove(Material material) => db.Remove(material);
}
