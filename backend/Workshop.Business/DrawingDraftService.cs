// الهدف: التحقق من الرسم وحدود المشروع وحفظ المسودة مع حماية مراجعتها.
// Purpose: Validate drawings and project scope, and save drafts with revision protection.

using System.Text.Json;
using System.Text.RegularExpressions;
using Workshop.Business.Abstractions;
using Workshop.Business.Design;
using Workshop.Business.DTO.DrawingDrafts;
using Workshop.Business.Entities;

namespace Workshop.Business;

/// <summary>Manages V2 drawing drafts independently of project items and pricing.</summary>
public sealed partial class DrawingDraftService(IDrawingDraftRepository drafts, IWorkshopUnitOfWork work)
{
    /// <summary>Describes a drawing draft that could not be found in its project.</summary>
    public const string DraftNotFoundMessage = "مسودة الرسم غير موجودة ضمن المشروع.";

    /// <summary>Lists all saved drafts in the project.</summary>
    public async Task<DrawingDraftSummaryResponse[]> ListAsync(long projectId, CancellationToken ct)
    {
        if (!await drafts.ProjectExistsAsync(projectId, ct))
        {
            throw new MissingResourceException("المشروع غير موجود.");
        }

        return await drafts.ListAsync(projectId, ct);
    }

    /// <summary>Reads one saved draft within the project, if present.</summary>
    public async Task<DrawingDraftResponse?> ReadAsync(long projectId, string draftId, CancellationToken ct)
    {
        var draft = await FindAsync(projectId, draftId, ct);
        return draft is null ? null : ToResponse(draft);
    }

    /// <summary>Creates a new draft with an optional item from the same project.</summary>
    public async Task<DrawingDraftResponse> CreateAsync(long projectId, DrawingDraftRequest request, CancellationToken ct)
    {
        var draftId = request.DraftId;
        if (draftId is null || draftId.Length > 32 || !DraftIdPattern().IsMatch(draftId))
        {
            throw new InvalidWorkshopRequestException("معرّف مسودة الرسم غير صالح.");
        }

        var design = ValidateDesign(request.Design);
        if (!await drafts.ProjectExistsAsync(projectId, ct))
        {
            throw new MissingResourceException("المشروع غير موجود.");
        }

        if (request.ItemId is long itemId && !await drafts.ItemExistsAsync(projectId, itemId, ct))
        {
            throw new MissingResourceException("القطعة المرتبطة بالمسودة غير موجودة ضمن المشروع.");
        }

        var draft = new DrawingDraft
        {
            ProjectId = projectId,
            DraftId = draftId,
            ItemId = request.ItemId,
            DesignJson = design,
            UpdatedAt = DateTime.UtcNow
        };
        drafts.Add(draft);
        await work.SaveAsync(ct);
        return ToResponse(draft);
    }

    /// <summary>Replaces a draft's drawing only if the client has the current revision.</summary>
    public async Task<DrawingDraftResponse> UpdateAsync(
        long projectId, string draftId, DrawingDraftRequest request, CancellationToken ct)
    {
        var draft = await RequireDraftAsync(projectId, draftId, ct);
        CheckRevision(draft, request.Revision);
        draft.DesignJson = ValidateDesign(request.Design);
        draft.Revision++;
        draft.UpdatedAt = DateTime.UtcNow;
        await work.SaveAsync(ct);
        return ToResponse(draft);
    }

    /// <summary>Removes a draft only if the client has the current revision.</summary>
    public async Task DeleteAsync(long projectId, string draftId, int? revision, CancellationToken ct)
    {
        var draft = await RequireDraftAsync(projectId, draftId, ct);
        CheckRevision(draft, revision);
        drafts.Remove(draft);
        await work.SaveAsync(ct);
    }

    private Task<DrawingDraft?> FindAsync(long projectId, string draftId, CancellationToken ct)
    {
        if (draftId.Length > 32 || !DraftIdPattern().IsMatch(draftId))
        {
            return Task.FromResult<DrawingDraft?>(null);
        }

        return drafts.FindAsync(projectId, draftId, ct);
    }

    private async Task<DrawingDraft> RequireDraftAsync(long projectId, string draftId, CancellationToken ct)
    {
        return await FindAsync(projectId, draftId, ct)
            ?? throw new MissingResourceException(DraftNotFoundMessage);
    }

    private static void CheckRevision(DrawingDraft draft, int? revision)
    {
        if (revision is null or < 1)
        {
            throw new InvalidWorkshopRequestException("أرسل رقم نسخة المسودة التي فتحتها.");
        }

        if (draft.Revision != revision)
        {
            throw new PersistenceConflictException("تم حفظ نسخة أحدث من المسودة. افتحها أو احفظ تعديلاتك كنسخة مستقلة.");
        }
    }

    private static JsonElement ValidateDesign(JsonElement design)
    {
        if (design.ValueKind is not JsonValueKind.Object ||
            !design.TryGetProperty("schemaVersion", out var version) ||
            version.ValueKind is not JsonValueKind.Number || !version.TryGetInt32(out var number) || number != 2)
        {
            throw new InvalidWorkshopRequestException("أرسل رسماً صالحاً من الإصدار الثاني لحفظ المسودة.");
        }

        try
        {
            LayoutReader.Read(design.GetRawText());
            return design.Clone();
        }
        catch (DesignException ex)
        {
            throw new InvalidWorkshopRequestException(ex.Code == "LIMIT_EXCEEDED"
                ? "تجاوز الرسم الحدود المسموحة للمسودة."
                : "تعذّر حفظ المسودة بسبب قياسات أو تقسيمات غير صالحة.");
        }
    }

    private static DrawingDraftResponse ToResponse(DrawingDraft draft)
    {
        return new DrawingDraftResponse(draft.ProjectId, draft.DraftId, draft.ItemId,
            draft.Revision, draft.UpdatedAt, draft.DesignJson);
    }

    [GeneratedRegex(@"\A(?:item-[1-9][0-9]{0,18}|[0-9a-f]{32})\z")]
    private static partial Regex DraftIdPattern();
}
