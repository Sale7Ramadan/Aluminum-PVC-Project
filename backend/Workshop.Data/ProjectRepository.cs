using Microsoft.EntityFrameworkCore;

namespace Workshop.Data;

/// <summary>Projects only the fields and aggregates needed by the job list.</summary>
/// <param name="Project">Project metadata and customer, without loaded child collections.</param>
/// <param name="Cost">Sum of unit cost times quantity.</param>
/// <param name="BaseSell">Sum of base unit selling price times quantity.</param>
/// <param name="ItemTotal">Sum of marked-up unit prices times quantity.</param>
/// <param name="Paid">Sum of payment amounts.</param>
/// <param name="ItemCount">Number of distinct item lines.</param>
public sealed record ProjectReadModel(Project Project, decimal Cost, decimal BaseSell, decimal ItemTotal, decimal Paid, int ItemCount);

/// <summary>Queries and tracks workshop projects, their priced items and payments.</summary>
/// <param name="db">Request-scoped PostgreSQL context.</param>
public sealed class ProjectRepository(WorkshopDbContext db)
{
    /// <summary>Lists project summaries using SQL aggregates.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>Projects ordered newest first with their pricing inputs.</returns>
    public Task<List<ProjectReadModel>> ListAsync(CancellationToken ct) =>
        db.Set<Project>().AsNoTracking().OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id).Include(p => p.Customer)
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

    /// <summary>Stages a new project, item or payment.</summary>
    /// <param name="entity">Entity or aggregate to insert.</param>
    public void Add(object entity) => db.Add(entity);

    /// <summary>Stages an aggregate or child entity for deletion.</summary>
    /// <param name="entity">Tracked entity to delete.</param>
    public void Remove(object entity) => db.Remove(entity);
}
