// الهدف: التحقق من القالب ومنع الكتابة فوق تعديل أحدث.
// Purpose: Validate V2 templates and reject stale writes.
using System.Text.Json;
using Workshop.Business.Abstractions;
using Workshop.Business.Design;
using Workshop.Business.DTO;
using Workshop.Business.Entities;
namespace Workshop.Business;

/// <summary>Manages reusable V2 snapshots.</summary>
public sealed class DrawingTemplateService(IDrawingTemplateRepository templates, IWorkshopUnitOfWork work)
{
    /// <summary>List templates independently of projects.</summary>
    public async Task<DrawingTemplateResponse[]> ListAsync(CancellationToken ct)
    {
        var rows = await templates.ListAsync(ct);
        return rows.Select(Response).ToArray();
    }

    /// <summary>Create or replace a validated snapshot.</summary>
    public async Task<DrawingTemplateResponse> SaveAsync(Guid? id, DrawingTemplateRequest request, CancellationToken ct)
    {
        var name = request.Name?.Trim();
        var category = request.Category?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 80 || string.IsNullOrEmpty(category) || category.Length > 40)
            throw new InvalidWorkshopRequestException("أدخل اسم القالب وتصنيفه ضمن الطول المسموح.");
        try
        {
            if (request.Design.ValueKind != JsonValueKind.Object || LayoutReader.Read(request.Design.GetRawText()) is not V2Layout)
                throw new InvalidWorkshopRequestException("اختار رسماً صالحاً للقالب.");
        }
        catch (DesignException)
        {
            throw new InvalidWorkshopRequestException("راجع قياسات الرسم قبل حفظ القالب.");
        }
        DrawingTemplate row;
        if (id.HasValue)
        {
            row = await CurrentAsync(id.Value, request.Revision, ct);
            row.Name = name;
            row.Category = category;
        }
        else
        {
            row = new DrawingTemplate { Id = Guid.NewGuid(), Name = name, Category = category };
            templates.Add(row);
        }
        row.Design = request.Design.Clone();
        row.Revision++;
        await work.SaveAsync(ct);
        return Response(row);
    }

    /// <summary>Delete only the reviewed version.</summary>
    public async Task DeleteAsync(Guid id, int revision, CancellationToken ct)
    {
        templates.Remove(await CurrentAsync(id, revision, ct));
        await work.SaveAsync(ct);
    }

    private async Task<DrawingTemplate> CurrentAsync(Guid id, int? revision, CancellationToken ct)
    {
        var row = await templates.FindAsync(id, ct) ?? throw new MissingResourceException("القالب غير موجود.");
        if (row.Revision != revision)
            throw new PersistenceConflictException("تغيّر القالب. أعد فتح المكتبة لمراجعة أحدث نسخة.");
        return row;
    }

    private static DrawingTemplateResponse Response(DrawingTemplate row)
    {
        return new DrawingTemplateResponse(row.Id, row.Name, row.Category, row.Design, row.Revision);
    }
}
