// الهدف: التحقق من أن خدمات الكتالوج والمشاريع تعمل عبر الواجهات ووحدة الحفظ.
// Purpose: Verify that catalog and project services work through the persistence interfaces.

using Workshop.Business.DTO.Customers;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Materials;
using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Projects;

namespace Workshop.Business.Tests.Persistence;

internal static class RepositoryInterfaceChecks
{
    public static async Task RunAsync()
    {
        await CatalogUsesPersistenceContracts();
        Console.WriteLine($"PASS {nameof(CatalogUsesPersistenceContracts)}");
        await ProjectUsesPersistenceContracts();
        Console.WriteLine($"PASS {nameof(ProjectUsesPersistenceContracts)}");
    }

    private static async Task CatalogUsesPersistenceContracts()
    {
        var store = new FakeWorkshopStore();
        var service = new CatalogService(store, store, store);
        var customer = await service.CreateCustomerAsync(new CustomerRequest { Name = "  Workshop client  " }, default);
        Check(customer.Id != 0 && customer.Name == "Workshop client", "customer is saved through its repository");
        Check((await service.ListCustomersAsync(default)).Single() == customer, "customer listing uses the repository");
        await service.DeleteCustomerAsync(customer.Id, default);
        await ExpectMissing(() => service.GetCustomerAsync(customer.Id, default), "deleted customer is missing");

        var material = await service.CreateMaterialAsync(new MaterialRequest { Name = "Profile", SellPrice = 6m }, default);
        await service.SetMaterialStatusAsync(material.Id, new MaterialStatusRequest { IsActive = false }, default);
        Check(!(await service.GetMaterialAsync(material.Id, default)).IsActive, "material status uses the material repository");
        Check(store.SaveCount == 4, "catalog writes commit once per operation");
    }

    private static async Task ProjectUsesPersistenceContracts()
    {
        var store = new FakeWorkshopStore();
        var catalog = new CatalogService(store, store, store);
        var projects = new ProjectService(store, store, store, store, new PricingService());
        var customer = await catalog.CreateCustomerAsync(new CustomerRequest { Name = "Client" }, default);
        var material = await catalog.CreateMaterialAsync(new MaterialRequest { Name = "Profile", CostPrice = 4m, SellPrice = 6m }, default);
        var project = await projects.CreateAsync(new ProjectCreateRequest { CustomerId = customer.Id, Title = "Door" }, default);
        var other = await projects.CreateAsync(new ProjectCreateRequest { CustomerId = customer.Id, Title = "Other job" }, default);

        var item = new ItemRequest
        {
            ItemName = "Door", WidthCm = 100, HeightCm = 150,
            Materials = [new MaterialSelectionRequest { MaterialId = material.Id, Usage = "perimeter" }],
        };
        int saves = store.SaveCount;
        var preview = await projects.PreviewAsync(project.Project.Id, null, item, default);
        Check(preview.Id == 0 && preview.LineFinalPrice == 30m && store.SaveCount == saves, "preview prices without committing");
        var saved = await projects.SaveItemAsync(project.Project.Id, null, item, default);
        Check(saved.Id != 0 && saved.LineFinalPrice == preview.LineFinalPrice && store.SaveCount == saves + 1, "item save commits once");
        await ExpectMissing(() => projects.GetItemAsync(other.Project.Id, saved.Id, default), "item lookup is project scoped");

        var payment = await projects.SavePaymentAsync(project.Project.Id, null,
            new PaymentRequest { Amount = 12m, PaymentDate = new DateOnly(2026, 1, 2) }, default);
        await ExpectMissing(() => projects.GetPaymentAsync(other.Project.Id, payment.Id, default), "payment lookup is project scoped");
        var details = await projects.DetailsAsync(project.Project.Id, default);
        Check(details.Project.Totals.Remaining == 18m && store.SaveCount == saves + 2, "payment and item share project totals");
    }

    private static async Task ExpectMissing(Func<Task> operation, string scenario)
    {
        try
        {
            await operation();
        }
        catch (MissingResourceException)
        {
            return;
        }
        throw new InvalidOperationException($"Expected a missing resource: {scenario}.");
    }

    private static void Check(bool condition, string scenario)
    {
        if (!condition)
            throw new InvalidOperationException($"Repository contract failed: {scenario}.");
    }
}
