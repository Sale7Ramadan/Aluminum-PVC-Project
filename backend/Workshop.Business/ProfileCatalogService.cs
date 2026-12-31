// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using System.Text.Json;
using Workshop.Business.DTO;
using Workshop.Business.Entities;
using Workshop.Business.Abstractions;
namespace Workshop.Business;

/// <summary>Validate references and prevent overwriting newer changes.</summary>
public sealed class ProfileCatalogService(IProfileCatalogRepository repository, IWorkshopUnitOfWork work)
{
    /// <summary>Read the saved catalogue or indicate first use.</summary>
    public async Task<ProfileCatalogDto?> ReadAsync(CancellationToken ct)
    {
        var row = await repository.LoadAsync(ct);
        return row?.Content.Deserialize<ProfileCatalogDto>();
    }

    /// <summary>Save the complete list in one transaction.</summary>
    public async Task<ProfileCatalogDto> SaveAsync(ProfileCatalogDto input, CancellationToken ct)
    {
        var codes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in input.Profiles)
        {
            if (p is null || !Valid(p.Code) || !Valid(p.Name) || !codes.Add(p.Code) ||
                p.Shape is < 1 or > 12 || p.Face is <= 0 or > 1000 || p.Depth is <= 0 or > 1000 ||
                p.Wall is <= 0 or > 100 || p.Length is <= 0 or > 100 || p.Weight is <= 0 or > 1000 ||
                p.Price is < 0 or > 100000000)
                throw new InvalidWorkshopRequestException("راجع اسم القطاع ورمزه وقياساته. لا تكرّر الرمز.");
        }
        foreach (var s in input.Systems)
        {
            if (s is null || !Valid(s.Name) || !names.Add(s.Name) || !Valid(s.Material))
                throw new InvalidWorkshopRequestException("اكتب اسم نظام غير مكرر ونوع المادة.");
            foreach (var code in new[] {s.Frame,s.Divider,s.Sash,s.Sliding,s.Bead})
            {
                if (!input.Profiles.Any(p => p.Code == code && (!s.Active || p.Active)))
                    throw new InvalidWorkshopRequestException("راجع قطاعات نظام " + s.Name + " واختر قطاعاً مفعلاً لكل دور.");
            }
        }
        ValidateSupplies(input.Supplies);
        var row = await repository.LoadAsync(ct);
        if ((row?.Revision ?? 0) != input.Revision)
            throw new PersistenceConflictException("تغيّر الكتالوج من جهاز آخر. أعد تحميل الصفحة قبل الحفظ.");
        if (row == null)
        {
            row = new ProfileCatalog { Id = 1 };
            repository.Add(row);
        }
        // Older clients do not send the supply list.
        var supplies = input.Supplies ?? (row.Revision == 0 ? [] : row.Content.Deserialize<ProfileCatalogDto>()?.Supplies ?? Array.Empty<SupplyEntry>());
        var result = input with { Revision = ++row.Revision, Supplies = supplies };
        row.Content = JsonSerializer.SerializeToElement(result);
        await work.SaveAsync(ct);
        return result;
    }

    private static void ValidateSupplies(SupplyEntry[]? supplies)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var codes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in supplies ?? [])
        {
            if (item is null || item.Kind is not ("glass" or "hardware" or "seal" or "steel" or "finish") ||
                !Valid(item.Name) || !Valid(item.Unit) || item.Notes?.Length > 200 ||
                !names.Add(item.Kind + ":" + item.Name) || item.Code?.Length > 48 ||
                (!string.IsNullOrWhiteSpace(item.Code) && !codes.Add(item.Kind + ":" + item.Code.Trim())))
                throw new InvalidWorkshopRequestException("راجع الاسم والوحدة. لا تكرّر الاسم أو الرمز داخل القسم نفسه.");

            if (item.Price is < 0 or > 100000000 || item.Weight is <= 0 or > 1000 ||
                item.Width is <= 0 or > 10000 || item.Height is <= 0 or > 10000 ||
                item.Length is <= 0 or > 100 || item.Thickness is <= 0 or > 200)
                throw new InvalidWorkshopRequestException("راجع السعر والقياسات للمادة " + item.Name + ".");

            if (item.Kind == "glass" && item.Thickness is null)
                throw new InvalidWorkshopRequestException("أدخل سماكة الزجاج بالملم.");
            if (item.Kind is "glass" or "finish" &&
                (item.Color is not { Length: 7 } || item.Color[0] != '#' || !item.Color.Skip(1).All(Uri.IsHexDigit)))
                throw new InvalidWorkshopRequestException("اختر لوناً صالحاً من لوحة الألوان.");
        }
    }

    private static bool Valid(string? value)
    {
        return !string.IsNullOrWhiteSpace(value) && value.Length <= 48 && value.Trim() == value;
    }
}
