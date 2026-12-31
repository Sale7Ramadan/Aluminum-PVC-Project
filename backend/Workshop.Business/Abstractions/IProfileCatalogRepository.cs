// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using Workshop.Business.Entities;
namespace Workshop.Business.Abstractions;

/// <summary>Provides the single workshop catalogue.</summary>
public interface IProfileCatalogRepository
{
    /// <summary>Read for editing.</summary>
    Task<ProfileCatalog?> LoadAsync(CancellationToken ct);
    /// <summary>Stage the first version.</summary>
    void Add(ProfileCatalog catalog);
}
