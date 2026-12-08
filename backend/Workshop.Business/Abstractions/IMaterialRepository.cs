// الهدف: تعريف عمليات تخزين مواد الكتالوج وقراءة المواد اللازمة للتسعير.
// Purpose: Define catalog material persistence and the material lookups used by pricing.

using Workshop.Business.DTO.Materials;
using Workshop.Business.Entities;

namespace Workshop.Business.Abstractions;

/// <summary>Reads catalog materials and stages changes for the current unit of work.</summary>
public interface IMaterialRepository
{
    /// <summary>Checks whether the workshop already has catalog materials.</summary>
    Task<bool> AnyAsync(CancellationToken ct);

    /// <summary>Lists materials, including disabled entries, in name and identifier order.</summary>
    Task<MaterialResponse[]> ListAsync(CancellationToken ct);

    /// <summary>Reads a catalog material by identifier.</summary>
    Task<MaterialResponse?> ReadAsync(long id, CancellationToken ct);

    /// <summary>Finds a material tracked by the unit of work.</summary>
    Task<Material?> FindAsync(long id, CancellationToken ct);

    /// <summary>Reads pricing inputs keyed by the requested material identifiers.</summary>
    Task<IReadOnlyDictionary<long, MaterialPricingInput>> FindForPricingAsync(long[] ids, CancellationToken ct);

    /// <summary>Stages a new material for insertion.</summary>
    void Add(Material material);

    /// <summary>Stages a material for deletion.</summary>
    void Remove(Material material);
}
