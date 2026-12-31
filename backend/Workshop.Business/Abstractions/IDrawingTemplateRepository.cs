// الهدف: عقد تخزين القوالب المشتركة ضمن الورشة.
// Purpose: Define storage operations for workshop templates.
using Workshop.Business.Entities;
namespace Workshop.Business.Abstractions;

/// <summary>Persistence of workshop-wide templates.</summary>
public interface IDrawingTemplateRepository
{
    /// <summary>Read the catalogue for preview.</summary>
    Task<DrawingTemplate[]> ListAsync(CancellationToken ct);
    /// <summary>Load an editable template.</summary>
    Task<DrawingTemplate?> FindAsync(Guid id, CancellationToken ct);
    /// <summary>Stage insertion.</summary>
    void Add(DrawingTemplate template);
    /// <summary>Stage removal.</summary>
    void Remove(DrawingTemplate template);
}
