// الهدف: قراءة القوالب وتسجيل تغييراتها في سياق الورشة.
// Purpose: Query and stage changes to workshop templates.
using Microsoft.EntityFrameworkCore;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;
namespace Workshop.Data.Repositories;

/// <summary>PostgreSQL template catalogue.</summary>
public sealed class DrawingTemplateRepository(WorkshopDbContext db) : IDrawingTemplateRepository
{
    /// <inheritdoc />
    public Task<DrawingTemplate[]> ListAsync(CancellationToken ct)
    {
        return db.Set<DrawingTemplate>().AsNoTracking().OrderBy(t => t.Category).ThenBy(t => t.Name).ToArrayAsync(ct);
    }
    /// <inheritdoc />
    public Task<DrawingTemplate?> FindAsync(Guid id, CancellationToken ct)
    {
        return db.Set<DrawingTemplate>().SingleOrDefaultAsync(t => t.Id == id, ct);
    }
    /// <inheritdoc />
    public void Add(DrawingTemplate template) => db.Add(template);
    /// <inheritdoc />
    public void Remove(DrawingTemplate template) => db.Remove(template);
}
