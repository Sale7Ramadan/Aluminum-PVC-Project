// الهدف: تعريف عمليات تخزين الزبائن التي تحتاجها خدمات الورشة.
// Purpose: Define the customer persistence operations required by workshop services.

using Workshop.Business.Entities;

namespace Workshop.Business.Abstractions;

/// <summary>Reads customers and stages changes for the current unit of work.</summary>
public interface ICustomerRepository
{
    /// <summary>Checks whether the workshop already has customers.</summary>
    Task<bool> AnyAsync(CancellationToken ct);

    /// <summary>Lists customers in name and identifier order.</summary>
    Task<IReadOnlyList<Customer>> ListAsync(CancellationToken ct);

    /// <summary>Finds a customer for reading or for changes committed by the unit of work.</summary>
    Task<Customer?> FindAsync(long id, CancellationToken ct);

    /// <summary>Stages a new customer for insertion.</summary>
    void Add(Customer customer);

    /// <summary>Stages a customer for deletion.</summary>
    void Remove(Customer customer);
}
