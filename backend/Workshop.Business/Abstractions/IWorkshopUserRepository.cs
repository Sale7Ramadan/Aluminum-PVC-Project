// الهدف: تعريف عمليات تخزين حساب المعلم اللازمة للمصادقة.
// Purpose: Define the owner account storage operations used for authentication.

using Workshop.Business.Entities;

namespace Workshop.Business.Abstractions;

/// <summary>Provides access to the workshop's owner account.</summary>
public interface IWorkshopUserRepository
{
    /// <summary>Loads the owner for authentication and optional password rehashing.</summary>
    Task<WorkshopUser?> FindOwnerAsync(CancellationToken ct);

    /// <summary>Stages the first owner account for insertion.</summary>
    void Add(WorkshopUser owner);
}
