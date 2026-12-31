// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using Workshop.Business.Entities;
using Workshop.Business.Abstractions;
namespace Workshop.Data.Repositories;

/// <summary>Persistence for workshop profiles.</summary>
public sealed class ProfileCatalogRepository(WorkshopDbContext db) : IProfileCatalogRepository
{
    /// <summary>Read the singleton.</summary>
    public async Task<ProfileCatalog?> LoadAsync(CancellationToken ct)
    {
        return await db.Set<ProfileCatalog>().FindAsync([1], ct);
    }

    /// <summary>Stage the first catalogue.</summary>
    public void Add(ProfileCatalog catalog)
    {
        db.Add(catalog);
    }
}
