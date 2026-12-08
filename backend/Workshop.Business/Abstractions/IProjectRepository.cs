// الهدف: تعريف عمليات تخزين المشاريع وقطعها ودفعاتها ضمن حدود المشروع.
// Purpose: Define project persistence and project-scoped item and payment operations.

using Workshop.Business.Entities;

namespace Workshop.Business.Abstractions;

/// <summary>Reads and stages changes to project aggregates and their children.</summary>
public interface IProjectRepository
{
    /// <summary>Lists projects with pricing and payment inputs, newest first.</summary>
    Task<IReadOnlyList<ProjectReadModel>> ListAsync(CancellationToken ct);

    /// <summary>Finds a project and its customer for operations that may change the project.</summary>
    Task<Project?> FindAsync(long id, CancellationToken ct);

    /// <summary>Reads a consistent snapshot of a project, its item prices and its payments.</summary>
    Task<Project?> DetailsAsync(long id, CancellationToken ct);

    /// <summary>Finds an item with its material snapshots within the given project.</summary>
    Task<ProjectItem?> ItemAsync(long projectId, long id, CancellationToken ct);

    /// <summary>Finds a payment within the given project.</summary>
    Task<Payment?> PaymentAsync(long projectId, long id, CancellationToken ct);

    /// <summary>Stages a new project and its children for insertion.</summary>
    void Add(Project project);

    /// <summary>Stages an item for insertion.</summary>
    void Add(ProjectItem item);

    /// <summary>Stages a payment for insertion.</summary>
    void Add(Payment payment);

    /// <summary>Stages a project for deletion.</summary>
    void Remove(Project project);

    /// <summary>Stages an item for deletion.</summary>
    void Remove(ProjectItem item);

    /// <summary>Stages a payment for deletion.</summary>
    void Remove(Payment payment);
}
