using Microsoft.EntityFrameworkCore;

namespace Workshop.Data;

/// <summary>Reads and tracks customer and material catalog entries.</summary>
/// <param name="db">Request-scoped PostgreSQL context.</param>
public sealed class CatalogRepository(WorkshopDbContext db)
{
    /// <summary>Checks for catalog entries before populating a new workshop with examples.</summary>
    /// <param name="ct">Operation cancellation token.</param>
    /// <returns>True when a customer or material already exists.</returns>
    public async Task<bool> HasEntriesAsync(CancellationToken ct) =>
        await db.Set<Customer>().AnyAsync(ct) || await db.Set<Material>().AnyAsync(ct);

    /// <summary>Lists customers alphabetically.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Customer list for browsing.</returns>
    public Task<List<Customer>> CustomersAsync(CancellationToken ct) =>
        db.Set<Customer>().AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id).ToListAsync(ct);

    /// <summary>Finds and tracks a customer for reading or editing.</summary>
    /// <param name="id">Customer identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The customer or null when absent.</returns>
    public Task<Customer?> CustomerAsync(long id, CancellationToken ct) =>
        db.Set<Customer>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <summary>Lists catalog materials, including disabled entries.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Alphabetically ordered materials.</returns>
    public Task<List<Material>> MaterialsAsync(CancellationToken ct) =>
        db.Set<Material>().AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id).ToListAsync(ct);

    /// <summary>Finds and tracks a catalog material.</summary>
    /// <param name="id">Material identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The material or null when absent.</returns>
    public Task<Material?> MaterialAsync(long id, CancellationToken ct) =>
        db.Set<Material>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <summary>Reads the catalog values for a set of requested materials in one query.</summary>
    /// <param name="ids">Requested identifiers without duplicate values.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Existing materials keyed by identifier.</returns>
    public Task<Dictionary<long, Material>> MaterialsByIdAsync(long[] ids, CancellationToken ct) =>
        db.Set<Material>().AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);

    /// <summary>Stages a new customer or material for insertion.</summary>
    /// <param name="entry">Catalog entity to insert.</param>
    public void Add(object entry) => db.Add(entry);

    /// <summary>Stages a catalog entry for deletion subject to foreign-key restrictions.</summary>
    /// <param name="entry">Tracked catalog entity.</param>
    public void Remove(object entry) => db.Remove(entry);
}
