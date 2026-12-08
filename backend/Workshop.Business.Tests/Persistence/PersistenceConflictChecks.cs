// الهدف: اختبار ترجمة أخطاء الحفظ المعروفة والحفاظ على الاستثناء الأصلي.
// Purpose: Verify translation of expected save failures and preservation of original exceptions.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;
using Workshop.Data;

namespace Workshop.Business.Tests.Persistence;

internal static class PersistenceConflictChecks
{
    public static async Task RunAsync()
    {
        var checks = new (string Name, Exception Failure, string? ConflictMessage)[]
        {
            ("ConcurrencyConflict", new DbUpdateConcurrencyException("Simulated stale row."),
                "تغيّر السجل في عملية أخرى. حدّث الصفحة وحاول مجدداً."),
            ("ForeignKeyConflict", PostgresFailure(PostgresErrorCodes.ForeignKeyViolation),
                "تعذّر الحفظ بسبب تعارض في البيانات المرتبطة."),
            ("UniqueConflict", PostgresFailure(PostgresErrorCodes.UniqueViolation),
                "تعذّر الحفظ بسبب وجود قيمة مكررة."),
            ("UnexpectedPostgresFailure", PostgresFailure(PostgresErrorCodes.CheckViolation), null),
            ("UnexpectedSaveFailure", new InvalidOperationException("Simulated save failure."), null),
        };

        foreach (var (name, failure, conflictMessage) in checks)
        {
            var actual = await CaptureSaveFailureAsync(failure);

            if (conflictMessage is null)
            {
                if (!ReferenceEquals(actual, failure))
                    throw new InvalidOperationException($"{name}: expected the original exception.", actual);
            }
            else
            {
                if (actual is not PersistenceConflictException conflict ||
                    conflict.Message != conflictMessage ||
                    !ReferenceEquals(conflict.InnerException, failure))
                {
                    throw new InvalidOperationException($"{name}: expected the localized conflict with its original cause.", actual);
                }
            }

            Console.WriteLine($"PASS {name}");
        }
    }

    private static DbUpdateException PostgresFailure(string sqlState) =>
        new("Simulated update failure.", new PostgresException("Simulated PostgreSQL error.", "ERROR", "ERROR", sqlState));

    private static async Task<Exception> CaptureSaveFailureAsync(Exception failure)
    {
        var options = new DbContextOptionsBuilder<WorkshopDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=workshop_conflict_tests;Username=tests")
            .AddInterceptors(new FailBeforeSave(failure))
            .Options;

        await using var db = new WorkshopDbContext(options);
        var work = new WorkshopUnitOfWork(db);
        try
        {
            await work.SaveAsync(default);
        }
        catch (Exception actual)
        {
            return actual;
        }

        throw new InvalidOperationException("Expected SaveAsync to fail.");
    }

    private sealed class FailBeforeSave(Exception failure) : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            return ValueTask.FromException<InterceptionResult<int>>(failure);
        }
    }
}
