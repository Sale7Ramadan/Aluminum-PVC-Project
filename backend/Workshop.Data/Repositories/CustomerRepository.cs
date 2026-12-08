// الهدف: تنفيذ عقد الزبائن باستخدام سياق EF Core المشترك في الطلب.
// Purpose: Implement the customer contract using the shared request-scoped EF Core context.

using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores workshop customers in PostgreSQL.</summary>
public sealed class CustomerRepository(WorkshopDbContext db) : ICustomerRepository
{
    /// <inheritdoc />
    public Task<bool> AnyAsync(CancellationToken ct) => db.Set<Customer>().AnyAsync(ct);

    /// <inheritdoc />
    public async Task<IReadOnlyList<Customer>> ListAsync(CancellationToken ct) =>
        await db.Set<Customer>().AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id).ToListAsync(ct);

    /// <inheritdoc />
    public Task<Customer?> FindAsync(long id, CancellationToken ct) =>
        db.Set<Customer>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <inheritdoc />
    public void Add(Customer customer) => db.Add(customer);

    /// <inheritdoc />
    public void Remove(Customer customer) => db.Remove(customer);
}
