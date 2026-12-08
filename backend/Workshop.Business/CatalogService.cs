using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Customers;
using Workshop.Business.DTO.Materials;
using Workshop.Data;

namespace Workshop.Business;

/// <summary>Manages customer contact records and the current material catalog.</summary>
/// <param name="customers">Customer persistence.</param>
/// <param name="materials">Material persistence.</param>
/// <param name="work">Unit of work shared by both repositories.</param>
public sealed class CatalogService(ICustomerRepository customers, IMaterialRepository materials, IWorkshopUnitOfWork work)
{
    /// <summary>Lists workshop customers.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Catalog entries ordered by name.</returns>
    public async Task<CustomerResponse[]> ListCustomersAsync(CancellationToken ct) =>
        (await customers.ListAsync(ct)).Select(ToDto).ToArray();

    /// <summary>Reads an existing customer.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested entry.</returns>
    public async Task<CustomerResponse> GetCustomerAsync(long id, CancellationToken ct) =>
        ToDto(await RequireCustomerAsync(id, ct));

    /// <summary>Adds a customer to the workshop catalog.</summary>
    /// <param name="request">Validated contact information.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The persisted entry.</returns>
    public async Task<CustomerResponse> CreateCustomerAsync(CustomerRequest request, CancellationToken ct)
    {
        var entry = new Customer();
        Apply(entry, request);
        customers.Add(entry);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    /// <summary>Updates an existing customer.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="request">Validated contact information.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The updated entry.</returns>
    public async Task<CustomerResponse> UpdateCustomerAsync(long id, CustomerRequest request, CancellationToken ct)
    {
        var entry = await RequireCustomerAsync(id, ct);
        Apply(entry, request);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    /// <summary>Removes an unreferenced customer.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after deletion.</returns>
    public async Task DeleteCustomerAsync(long id, CancellationToken ct)
    {
        customers.Remove(await RequireCustomerAsync(id, ct));
        await work.SaveAsync(ct);
    }

    private async Task<Customer> RequireCustomerAsync(long id, CancellationToken ct) =>
        await customers.FindAsync(id, ct) ?? throw new MissingResourceException("الزبون غير موجود.");

    private static void Apply(Customer entry, CustomerRequest request)
    {
        entry.Name = request.Name.Trim();
        entry.Phone = request.Phone?.Trim();
        entry.Address = request.Address?.Trim();
        entry.Notes = request.Notes?.Trim();
    }

    private static CustomerResponse ToDto(Customer entry) =>
        new(entry.Id, entry.Name, entry.Phone, entry.Address, entry.Notes, entry.CreatedAt);

    /// <summary>Lists catalog materials including disabled materials.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Catalog entries ordered by name.</returns>
    public async Task<MaterialResponse[]> ListMaterialsAsync(CancellationToken ct) =>
        (await materials.ListAsync(ct)).Select(ToDto).ToArray();

    /// <summary>Reads an existing material.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The requested entry.</returns>
    public async Task<MaterialResponse> GetMaterialAsync(long id, CancellationToken ct) =>
        ToDto(await RequireMaterialAsync(id, ct));

    /// <summary>Adds a material to the workshop catalog.</summary>
    /// <param name="request">Validated catalog settings.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The persisted entry.</returns>
    public async Task<MaterialResponse> CreateMaterialAsync(MaterialRequest request, CancellationToken ct)
    {
        var entry = new Material();
        Apply(entry, request);
        materials.Add(entry);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    /// <summary>Updates an existing material.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="request">Validated catalog settings.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The updated entry.</returns>
    public async Task<MaterialResponse> UpdateMaterialAsync(long id, MaterialRequest request, CancellationToken ct)
    {
        var entry = await RequireMaterialAsync(id, ct);
        Apply(entry, request);
        await work.SaveAsync(ct);
        return ToDto(entry);
    }

    /// <summary>Removes an unreferenced material.</summary>
    /// <param name="id">Entry identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after deletion.</returns>
    public async Task DeleteMaterialAsync(long id, CancellationToken ct)
    {
        materials.Remove(await RequireMaterialAsync(id, ct));
        await work.SaveAsync(ct);
    }

    private async Task<Material> RequireMaterialAsync(long id, CancellationToken ct) =>
        await materials.FindAsync(id, ct) ?? throw new MissingResourceException("المادة غير موجودة.");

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

    /// <summary>Enables or disables new selections of a material.</summary>
    /// <param name="id">Material identifier.</param>
    /// <param name="request">Target availability.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The updated catalog entry.</returns>
    public async Task<MaterialResponse> SetMaterialStatusAsync(long id, MaterialStatusRequest request, CancellationToken ct)
    {
        var material = await RequireMaterialAsync(id, ct);
        material.IsActive = request.IsActive;
        await work.SaveAsync(ct);
        return ToDto(material);
    }
}
