using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;

namespace Workshop.Data.Repositories;

/// <summary>Queries and tracks workshop projects, their priced items and payments.</summary>
/// <param name="db">Request-scoped PostgreSQL context.</param>
public sealed class ProjectRepository(WorkshopDbContext db) : IProjectRepository
{
    /// <summary>Lists project summaries using SQL aggregates.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Projects ordered newest first with their pricing inputs.</returns>
    public async Task<IReadOnlyList<ProjectReadModel>> ListAsync(CancellationToken ct) =>
        await db.Set<Project>().AsNoTracking().OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id).Include(p => p.Customer)
            .Select(p => new ProjectReadModel(p, p.Items.Sum(i => i.UnitCostTotal * i.Quantity),
                p.Items.Sum(i => i.UnitBaseSellTotal * i.Quantity), p.Items.Sum(i => i.UnitFinalPrice * i.Quantity),
                p.Payments.Sum(x => x.Amount), p.Items.Count)).ToListAsync(ct);

    /// <summary>Loads a project and its customer.</summary>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The tracked project or null when absent.</returns>
    public Task<Project?> FindAsync(long id, CancellationToken ct) =>
        db.Set<Project>().Include(x => x.Customer).SingleOrDefaultAsync(x => x.Id == id, ct);

    /// <summary>Reads a complete project in a consistent PostgreSQL snapshot.</summary>
    /// <param name="id">Project identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Project metadata, items, price snapshots and payments, or null.</returns>
    public async Task<Project?> DetailsAsync(long id, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var project = await db.Set<Project>().AsNoTracking().AsSplitQuery()
            .Include(x => x.Customer)
            .Include(x => x.Items.OrderBy(item => item.Id)).ThenInclude(x => x.Materials).ThenInclude(x => x.Material)
            .Include(x => x.Payments.OrderByDescending(p => p.PaymentDate).ThenByDescending(p => p.Id))
            .SingleOrDefaultAsync(x => x.Id == id, ct);
        await transaction.CommitAsync(ct);
        return project;
    }

    /// <summary>Loads a project's item and its snapshotted materials.</summary>
    /// <param name="projectId">Identifier of the owning project.</param>
    /// <param name="id">Item identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The tracked item or null if it does not belong to the project.</returns>
    public Task<ProjectItem?> ItemAsync(long projectId, long id, CancellationToken ct) =>
        db.Set<ProjectItem>().Include(x => x.Materials).ThenInclude(x => x.Material)
            .SingleOrDefaultAsync(x => x.ProjectId == projectId && x.Id == id, ct);

    /// <summary>Loads a payment scoped to its owning project.</summary>
    /// <param name="projectId">Identifier of the owning project.</param>
    /// <param name="id">Payment identifier.</param>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>The tracked payment or null for an unmatched project and payment pair.</returns>
    public Task<Payment?> PaymentAsync(long projectId, long id, CancellationToken ct) =>
        db.Set<Payment>().SingleOrDefaultAsync(x => x.ProjectId == projectId && x.Id == id, ct);

    /// <inheritdoc />
    public void Add(Project project) => db.Add(project);

    /// <inheritdoc />
    public void Add(ProjectItem item) => db.Add(item);

    /// <inheritdoc />
    public void Add(Payment payment) => db.Add(payment);

    /// <inheritdoc />
    public void Remove(Project project) => db.Remove(project);

    /// <inheritdoc />
    public void Remove(ProjectItem item) => db.Remove(item);

    /// <inheritdoc />
    public void Remove(Payment payment) => db.Remove(payment);
}
