// الهدف: توفير تنفيذ اختبار للواجهات يعمل في الذاكرة من دون قاعدة بيانات.
// Purpose: Supply in-memory test implementations of the persistence interfaces.

using Workshop.Business.Abstractions;
using Workshop.Business.DTO.Customers;
using Workshop.Business.DTO.Materials;
using Workshop.Business.Entities;

namespace Workshop.Business.Tests.Persistence;

internal sealed class FakeWorkshopStore : ICustomerRepository, IMaterialRepository, IProjectRepository, IWorkshopUnitOfWork
{
    private readonly List<Customer> customers = [];
    private readonly List<Material> materials = [];
    private readonly List<Project> projects = [];
    private long nextId = 1;

    public int SaveCount { get; private set; }
    public IReadOnlyList<ProjectReadModel> ProjectList { get; set; } = [];

    Task<bool> ICustomerRepository.AnyAsync(CancellationToken ct) => Task.FromResult(customers.Count != 0);
    Task<CustomerResponse[]> ICustomerRepository.ListAsync(CancellationToken ct)
    {
        var list = customers.OrderBy(customer => customer.Name).ThenBy(customer => customer.Id)
            .Select(ToCustomerResponse).ToArray();

        return Task.FromResult(list);
    }

    Task<CustomerResponse?> ICustomerRepository.ReadAsync(long id, CancellationToken ct)
    {
        var customer = customers.SingleOrDefault(customer => customer.Id == id);
        return Task.FromResult(customer is null ? null : ToCustomerResponse(customer));
    }

    Task<Customer?> ICustomerRepository.FindAsync(long id, CancellationToken ct) =>
        Task.FromResult(customers.SingleOrDefault(customer => customer.Id == id));

    Task<bool> IMaterialRepository.AnyAsync(CancellationToken ct) => Task.FromResult(materials.Count != 0);
    Task<MaterialResponse[]> IMaterialRepository.ListAsync(CancellationToken ct)
    {
        var list = materials.OrderBy(material => material.Name).ThenBy(material => material.Id)
            .Select(ToMaterialResponse).ToArray();

        return Task.FromResult(list);
    }

    Task<MaterialResponse?> IMaterialRepository.ReadAsync(long id, CancellationToken ct)
    {
        var material = materials.SingleOrDefault(material => material.Id == id);
        return Task.FromResult(material is null ? null : ToMaterialResponse(material));
    }

    Task<Material?> IMaterialRepository.FindAsync(long id, CancellationToken ct) =>
        Task.FromResult(materials.SingleOrDefault(material => material.Id == id));
    public Task<IReadOnlyDictionary<long, MaterialPricingInput>> FindForPricingAsync(long[] ids, CancellationToken ct)
    {
        IReadOnlyDictionary<long, MaterialPricingInput> inputs = materials
            .Where(material => ids.Contains(material.Id))
            .Select(material => new MaterialPricingInput(material.Id, material.Name, material.Unit,
                material.CostPrice, material.SellPrice, material.CalculationDivisor, material.IsActive))
            .ToDictionary(input => input.Id);

        return Task.FromResult(inputs);
    }

    public Task<IReadOnlyList<ProjectReadModel>> ListAsync(CancellationToken ct) =>
        Task.FromResult(ProjectList);
    public Task<Project?> FindAsync(long id, CancellationToken ct) => Task.FromResult(projects.SingleOrDefault(project => project.Id == id));
    public Task<Project?> DetailsAsync(long id, CancellationToken ct) => FindAsync(id, ct);
    public Task<ProjectItem?> ItemAsync(long projectId, long id, CancellationToken ct) =>
        Task.FromResult(projects.SingleOrDefault(project => project.Id == projectId)?.Items.SingleOrDefault(item => item.Id == id));
    public Task<Payment?> PaymentAsync(long projectId, long id, CancellationToken ct) =>
        Task.FromResult(projects.SingleOrDefault(project => project.Id == projectId)?.Payments.SingleOrDefault(payment => payment.Id == id));

    public void Add(Customer customer) => customers.Add(customer);
    public void Add(Material material) => materials.Add(material);
    public void Add(Project project) => projects.Add(project);
    public void Add(ProjectItem item) => projects.Single(project => project.Id == item.ProjectId).Items.Add(item);
    public void Add(Payment payment) => projects.Single(project => project.Id == payment.ProjectId).Payments.Add(payment);
    public void Remove(Customer customer) => customers.Remove(customer);
    public void Remove(Material material) => materials.Remove(material);
    public void Remove(Project project) => projects.Remove(project);
    public void Remove(ProjectItem item) => projects.Single(project => project.Id == item.ProjectId).Items.Remove(item);
    public void Remove(Payment payment) => projects.Single(project => project.Id == payment.ProjectId).Payments.Remove(payment);

    private static CustomerResponse ToCustomerResponse(Customer customer) =>
        new(customer.Id, customer.Name, customer.Phone, customer.Address, customer.Notes, customer.CreatedAt);

    private static MaterialResponse ToMaterialResponse(Material material) =>
        new(material.Id, material.Name, material.Category, material.Unit, material.CostPrice, material.SellPrice,
            material.CalculationDivisor, material.IsActive, material.CreatedAt);

    public Task SaveAsync(CancellationToken ct)
    {
        SaveCount++;
        foreach (var customer in customers.Where(customer => customer.Id == 0))
            customer.Id = nextId++;
        foreach (var material in materials.Where(material => material.Id == 0))
            material.Id = nextId++;
        foreach (var project in projects)
        {
            if (project.Id == 0)
                project.Id = nextId++;
            foreach (var item in project.Items.Where(item => item.Id == 0))
            {
                item.Id = nextId++;
                item.ProjectId = project.Id;
                foreach (var line in item.Materials)
                {
                    line.ProjectItemId = item.Id;
                    line.Material = materials.Single(material => material.Id == line.MaterialId);
                }
            }
            foreach (var payment in project.Payments.Where(payment => payment.Id == 0))
            {
                payment.Id = nextId++;
                payment.ProjectId = project.Id;
            }
        }
        return Task.CompletedTask;
    }
}
