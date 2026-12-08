// الهدف: تنفيذ عقد الزبائن باستخدام سياق EF Core المشترك في الطلب.
// Purpose: Implement the customer contract using the shared request-scoped EF Core context.

using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Customers;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores workshop customers in PostgreSQL.</summary>
public sealed class CustomerRepository(WorkshopDbContext db) : ICustomerRepository
{
    private static readonly Expression<Func<Customer, CustomerResponse>> CustomerFields =
        customer => new CustomerResponse(customer.Id, customer.Name, customer.Phone, customer.Address,
            customer.Notes, customer.CreatedAt);

    /// <inheritdoc />
    public Task<bool> AnyAsync(CancellationToken ct) => db.Set<Customer>().AnyAsync(ct);

    /// <inheritdoc />
    public Task<CustomerResponse[]> ListAsync(CancellationToken ct)
    {
        return db.Set<Customer>()
            .AsNoTracking()
            .OrderBy(customer => customer.Name)
            .ThenBy(customer => customer.Id)
            .Select(CustomerFields)
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<CustomerResponse?> ReadAsync(long id, CancellationToken ct)
    {
        return db.Set<Customer>()
            .AsNoTracking()
            .Where(customer => customer.Id == id)
            .Select(CustomerFields)
            .SingleOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public Task<Customer?> FindAsync(long id, CancellationToken ct) =>
        db.Set<Customer>().SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <inheritdoc />
    public void Add(Customer customer) => db.Add(customer);

    /// <inheritdoc />
    public void Remove(Customer customer) => db.Remove(customer);
}
