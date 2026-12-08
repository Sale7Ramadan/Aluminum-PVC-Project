using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Projects;
using Workshop.Data;

namespace Workshop.Business;

/// <summary>Creates a small example quote in an empty workshop for local testing.</summary>
/// <remarks>EF Core runs this service under the migration lock. Both saves participate in the migration seeding transaction.</remarks>
/// <param name="customers">Customer persistence for example data.</param>
/// <param name="materials">Material persistence for example data.</param>
/// <param name="projects">Project creation service that applies the regular pricing rules.</param>
/// <param name="work">Unit of work shared by the catalog and project services.</param>
public sealed class DemoDataSeeder(
    ICustomerRepository customers, IMaterialRepository materials, ProjectService projects, IWorkshopUnitOfWork work)
{
    /// <summary>Adds a customer, three materials, a priced window and a partial payment when the database is empty.</summary>
    /// <param name="ct">Operation cancellation token.</param>
    /// <returns>A task that completes when the sample is stored or the existing catalog is detected.</returns>
    public async Task SeedAsync(CancellationToken ct)
    {
        if (await customers.AnyAsync(ct) || await materials.AnyAsync(ct))
            return;

        var customer = new Customer { Name = "زبون تجريبي" };
        var frame = new Material
        {
            Name = "مقطع إطار ألمنيوم",
            Category = "profile",
            Unit = "meter",
            CostPrice = 6m,
            SellPrice = 9m
        };
        var glass = new Material
        {
            Name = "زجاج شفاف",
            Category = "glass",
            Unit = "sqm",
            CostPrice = 14m,
            SellPrice = 18m
        };
        var lockHandle = new Material
        {
            Name = "قفل نافذة",
            Category = "accessory",
            Unit = "piece",
            CostPrice = 3m,
            SellPrice = 5m
        };
        customers.Add(customer);
        materials.Add(frame);
        materials.Add(glass);
        materials.Add(lockHandle);
        await work.SaveAsync(ct);

        var project = await projects.StageCreateAsync(new ProjectCreateRequest
        {
            CustomerId = customer.Id,
            Title = "نافذة ألمنيوم تجريبية",
            Status = "in_progress",
            ProjectProfitType = "percent",
            ProjectProfitValue = 5m,
            DiscountAmount = 3m,
            Notes = "بيانات تجريبية للتعرّف على التسعير والدفعات.",
            Items =
            [
                new ItemRequest
                {
                    ItemName = "نافذة بغرفتين",
                    WidthCm = 120m,
                    HeightCm = 100m,
                    LayoutJson = new LayoutDto { VerticalDividers = [50m] },
                    ItemProfitType = "fixed",
                    ItemProfitValue = 8m,
                    Materials =
                    [
                        new MaterialSelectionRequest { MaterialId = frame.Id, Usage = "perimeter" },
                        new MaterialSelectionRequest { MaterialId = glass.Id, Usage = "area" },
                        new MaterialSelectionRequest { MaterialId = lockHandle.Id, Usage = "piece" }
                    ]
                }
            ]
        }, ct);
        project.Payments.Add(new Payment
        {
            Amount = 20m,
            PaymentDate = DateOnly.FromDateTime(DateTime.Today),
            Note = "دفعة تجريبية"
        });
        await work.SaveAsync(ct);
    }
}
