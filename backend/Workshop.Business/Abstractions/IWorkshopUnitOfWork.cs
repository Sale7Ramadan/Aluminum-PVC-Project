// الهدف: تعريف عملية اعتماد تغييرات حالة الاستخدام كوحدة حفظ واحدة.
// Purpose: Define one shared save operation for the changes in a use case.

namespace Workshop.Business.Abstractions;

/// <summary>Commits the pending changes staged by the repositories in the current scope.</summary>
public interface IWorkshopUnitOfWork
{
    /// <summary>Commits the pending changes.</summary>
    /// <param name="ct">Cancellation token for the save operation.</param>
    Task SaveAsync(CancellationToken ct);
}
