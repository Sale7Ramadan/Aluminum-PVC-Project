// الهدف: التحقق من أن خدمات الزبائن والمواد والمشاريع تعمل عبر الواجهات ووحدة الحفظ.
// Purpose: Verify that customer, material and project services work through the persistence interfaces.

using Workshop.Business.Abstractions;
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
        await CustomerUsesPersistenceContracts();
        Console.WriteLine($"PASS {nameof(CustomerUsesPersistenceContracts)}");
        await CatalogUsesPersistenceContracts();
        Console.WriteLine($"PASS {nameof(CatalogUsesPersistenceContracts)}");
        await ProjectUsesPersistenceContracts();
        Console.WriteLine($"PASS {nameof(ProjectUsesPersistenceContracts)}");
        await ProjectListUsesProjectedValues();
        Console.WriteLine($"PASS {nameof(ProjectListUsesProjectedValues)}");
    }

    private static async Task CustomerUsesPersistenceContracts()
    {
        var store = new FakeWorkshopStore();
        var service = new CustomerService(store, store);
        var customer = await service.CreateCustomerAsync(new CustomerRequest { Name = "  Workshop client  " }, default);
        Check(customer.Id != 0 && customer.Name == "Workshop client", "customer is saved through its repository");
        Check(store.SaveCount == 1, "customer creation commits once");
        Check((await service.ListCustomersAsync(default)).Single() == customer, "customer listing uses the repository");

        var updated = await service.UpdateCustomerAsync(customer.Id,
            new CustomerRequest { Name = "  Updated client  ", Phone = "  123  ", Address = "  Workshop  ", Notes = "  Test  " }, default);
        Check(updated.Id == customer.Id && updated.CreatedAt == customer.CreatedAt &&
            updated.Name == "Updated client" && updated.Phone == "123" && updated.Address == "Workshop" && updated.Notes == "Test",
            "customer updates preserve identity and trim contact details");
        Check((await service.GetCustomerAsync(customer.Id, default)) == updated, "customer lookup returns the updated details");
        Check(store.SaveCount == 2, "customer update commits once");

        await service.DeleteCustomerAsync(customer.Id, default);
        await ExpectMissing(() => service.GetCustomerAsync(customer.Id, default), "deleted customer is missing");
        Check(store.SaveCount == 3, "customer deletion commits once");
    }

    private static async Task CatalogUsesPersistenceContracts()
    {
        var store = new FakeWorkshopStore();
        var service = new CatalogService(store, store);
        var material = await service.CreateMaterialAsync(new MaterialRequest { Name = "Profile", SellPrice = 6m }, default);
        await service.SetMaterialStatusAsync(material.Id, new MaterialStatusRequest { IsActive = false }, default);
        var read = await service.GetMaterialAsync(material.Id, default);
        var listed = (await service.ListMaterialsAsync(default)).Single();
        var expected = material with { IsActive = false };
        Check(read == expected && listed == read,
            "material details and listing preserve inactive entries and catalog fields");
        Check(store.SaveCount == 2, "catalog writes commit once per operation");
    }

    private static async Task ProjectUsesPersistenceContracts()
    {
        var store = new FakeWorkshopStore();
        var customers = new CustomerService(store, store);
        var catalog = new CatalogService(store, store);
        var projects = new ProjectService(store, store, store, store, new PricingService());
        var customer = await customers.CreateCustomerAsync(new CustomerRequest { Name = "Client" }, default);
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

        await catalog.UpdateMaterialAsync(material.Id,
            new MaterialRequest { Name = "Updated profile", CostPrice = 100m, SellPrice = 200m, IsActive = false }, default);
        var editPreview = await projects.PreviewAsync(project.Project.Id, saved.Id, item, default);
        var retained = editPreview.Materials.Single();
        Check(retained.MaterialName == "Updated profile" && retained.CostPriceSnapshot == 4m &&
            retained.SellPriceSnapshot == 6m && editPreview.LineFinalPrice == saved.LineFinalPrice,
            "pricing projection retains saved prices after catalog changes");
    }

    private static async Task ProjectListUsesProjectedValues()
    {
        var createdAt = new DateTime(2026, 1, 2, 12, 0, 0, DateTimeKind.Utc);
        var priced = new ProjectReadModel(
            Id: 2, CustomerId: 1, CustomerName: "Client", Title: "Door", Status: "in_progress",
            Currency: "USD", ExchangeRate: 0.92m, SecondaryCurrency: "EUR",
            ProjectProfitType: "percent", ProjectProfitValue: 10m, DiscountAmount: 3m, Notes: "Delivery",
            CreatedAt: createdAt, ItemCount: 2, Cost: 12m, BaseSell: 25m, ItemTotal: 40m, Paid: 18m);
        var empty = priced with
        {
            Id = 1, Title = "Empty", ItemCount = 0, Cost = 0m, BaseSell = 0m, ItemTotal = 0m, Paid = 0m,
        };
        var store = new FakeWorkshopStore { ProjectList = [priced, empty] };
        var service = new ProjectService(store, store, store, store, new PricingService());

        var list = await service.ListAsync(default);
        var expectedTotals = new ProjectTotalsResponse(12m, 25m, 40m, 4m, 3m, 41m, 29m, 18m, 23m);
        var expected = new ProjectSummaryResponse(2, 1, "Client", "Door", "in_progress", "USD", 0.92m, "EUR",
            "percent", 10m, 3m, "Delivery", createdAt, 2, expectedTotals);

        Check(list.Length == 2 && list[0] == expected, "project summaries keep projected fields and pricing rules");
        Check(list[1].Id == 1 && list[1].Totals.FinalPrice == 0m && list[1].Totals.Remaining == 0m,
            "empty projects keep list order and cap the discount at the quote");
        Check(store.SaveCount == 0, "listing never commits changes");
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
