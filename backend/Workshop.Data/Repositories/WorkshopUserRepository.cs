// الهدف: قراءة حساب المعلم وحفظه عبر سياق PostgreSQL الحالي.
// Purpose: Load and stage the workshop owner through the existing PostgreSQL context.

using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;

namespace Workshop.Data.Repositories;

/// <summary>Stores the workshop owner in PostgreSQL.</summary>
public sealed class WorkshopUserRepository(WorkshopDbContext db) : IWorkshopUserRepository
{
    /// <inheritdoc />
    public Task<WorkshopUser?> FindOwnerAsync(CancellationToken ct)
    {
        return db.Set<WorkshopUser>().SingleOrDefaultAsync(user => user.Id == WorkshopUser.OwnerId, ct);
    }

    /// <inheritdoc />
    public void Add(WorkshopUser owner)
    {
        db.Set<WorkshopUser>().Add(owner);
    }
}
