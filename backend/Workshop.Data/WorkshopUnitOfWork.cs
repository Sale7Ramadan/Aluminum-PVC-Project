using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workshop.Business;
using Workshop.Business.Abstractions;

namespace Workshop.Data;

/// <summary>Persists all changes made in a request as one EF Core save operation.</summary>
/// <param name="db">Request-scoped PostgreSQL context shared with the repositories.</param>
public sealed class WorkshopUnitOfWork(WorkshopDbContext db) : IWorkshopUnitOfWork
{
    /// <summary>Saves tracked changes and translates expected constraint and concurrency failures.</summary>
    /// <param name="ct">Request cancellation token.</param>
    /// <returns>A task completing after the database writes finish.</returns>
    public async Task SaveAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            throw new PersistenceConflictException("تغيّر السجل في عملية أخرى. حدّث الصفحة وحاول مجدداً.", ex);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            throw new PersistenceConflictException("تعذّر الحفظ بسبب تعارض في البيانات المرتبطة.", ex);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new PersistenceConflictException("تعذّر الحفظ بسبب وجود قيمة مكررة.", ex);
        }
    }
}
