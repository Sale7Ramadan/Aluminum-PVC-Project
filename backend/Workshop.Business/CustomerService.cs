// الهدف: إدارة بيانات الزبائن باستخدام عقد المستودع ووحدة الحفظ.
// Purpose: Manage customer records through the repository contract and unit of work.

using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Customers;
using Workshop.Business.Entities;

namespace Workshop.Business;

#pragma warning disable CS1591

public sealed class CustomerService(ICustomerRepository customers, IWorkshopUnitOfWork work)
{
    private const string CustomerNotFound = "الزبون غير موجود.";

    public Task<CustomerResponse[]> ListCustomersAsync(CancellationToken ct) => customers.ListAsync(ct);

    public async Task<CustomerResponse> GetCustomerAsync(long id, CancellationToken ct)
    {
        return await customers.ReadAsync(id, ct) ?? throw new MissingResourceException(CustomerNotFound);
    }

    public async Task<CustomerResponse> CreateCustomerAsync(CustomerRequest request, CancellationToken ct)
    {
        var entry = new Customer();
        Apply(entry, request);
        customers.Add(entry);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    public async Task<CustomerResponse> UpdateCustomerAsync(long id, CustomerRequest request, CancellationToken ct)
    {
        var entry = await RequireCustomerAsync(id, ct);
        Apply(entry, request);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    public async Task DeleteCustomerAsync(long id, CancellationToken ct)
    {
        customers.Remove(await RequireCustomerAsync(id, ct));
        await work.SaveAsync(ct);
    }

    private async Task<Customer> RequireCustomerAsync(long id, CancellationToken ct) =>
        await customers.FindAsync(id, ct) ?? throw new MissingResourceException(CustomerNotFound);

    private static void Apply(Customer entry, CustomerRequest request)
    {
        entry.Name = request.Name.Trim();
        entry.Phone = request.Phone?.Trim();
        entry.Address = request.Address?.Trim();
        entry.Notes = request.Notes?.Trim();
    }

    private static CustomerResponse ToDto(Customer entry) =>
        new(entry.Id, entry.Name, entry.Phone, entry.Address, entry.Notes, entry.CreatedAt);
}
