// الهدف: اختبار قراءة مسودة الرسم عندما تكون موجودة أو غير محفوظة ضمن المشروع.
// Purpose: Verify reading existing drafts and handling drafts that are absent within the project.

using System.Text.Json;
using Workshop.Business.Abstractions;
using Workshop.Business.DTO.DrawingDrafts;
using Workshop.Business.Entities;

namespace Workshop.Business.Tests.Persistence;

internal static class DrawingDraftReadChecks
{
    public static async Task RunAsync()
    {
        var saved = new DrawingDraft
        {
            ProjectId = 2,
            DraftId = "item-3",
            ItemId = 3,
            Revision = 2,
            DesignJson = JsonSerializer.SerializeToElement(new { schemaVersion = 2 })
        };
        var repository = new DraftLookup(saved);
        var work = new FakeWorkshopStore();
        var service = new DrawingDraftService(repository, work);

        var found = await service.ReadAsync(2, "item-3", default);
        if (found is null || found.ProjectId != 2 || found.ItemId != 3 || found.Revision != 2)
            throw new InvalidOperationException("Reading an existing draft must return its saved revision.");
        Console.WriteLine("PASS ReadSavedDrawingDraft");

        if (await service.ReadAsync(2, "item-4", default) is not null ||
            await service.ReadAsync(1, "item-3", default) is not null)
        {
            throw new InvalidOperationException("A missing draft must return no result within the requested project.");
        }
        Console.WriteLine("PASS ReadMissingDrawingDraft");

        var reads = repository.ReadCount;
        if (await service.ReadAsync(2, "invalid", default) is not null || repository.ReadCount != reads)
            throw new InvalidOperationException("An invalid draft ID must not reach storage.");
        Console.WriteLine("PASS ReadInvalidDrawingDraftId");

        await ExpectMissingAsync(() => service.UpdateAsync(2, "item-4", new DrawingDraftRequest(saved.DesignJson, Revision: 1), default));
        await ExpectMissingAsync(() => service.DeleteAsync(2, "item-4", 1, default));
        if (work.SaveCount != 0)
            throw new InvalidOperationException("Changing a missing draft must not attempt a save.");
        Console.WriteLine("PASS MissingDrawingDraftWrites");
    }

    private static async Task ExpectMissingAsync(Func<Task> change)
    {
        try
        {
            await change();
        }
        catch (MissingResourceException exception) when (exception.Message == DrawingDraftService.DraftNotFoundMessage)
        {
            return;
        }

        throw new InvalidOperationException("Changing a missing draft must still report that it was not found.");
    }

    private sealed class DraftLookup(DrawingDraft saved) : IDrawingDraftRepository
    {
        public int ReadCount { get; private set; }

        public Task<DrawingDraft?> FindAsync(long projectId, string draftId, CancellationToken ct)
        {
            ReadCount++;
            var draft = saved.ProjectId == projectId && saved.DraftId == draftId ? saved : null;
            return Task.FromResult(draft);
        }

        public Task<bool> ProjectExistsAsync(long projectId, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> ItemExistsAsync(long projectId, long itemId, CancellationToken ct) => throw new NotSupportedException();
        public Task<DrawingDraftSummaryResponse[]> ListAsync(long projectId, CancellationToken ct) => throw new NotSupportedException();
        public void Add(DrawingDraft draft) => throw new NotSupportedException();
        public void Remove(DrawingDraft draft) => throw new NotSupportedException();
    }
}
