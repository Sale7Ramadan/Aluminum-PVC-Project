// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
using Workshop.Business;
using Workshop.Business.DTO;
using Microsoft.AspNetCore.Mvc;
namespace Workshop.Api.Controllers;

/// <summary>Authenticated workshop catalogue.</summary>
[ApiController]
[Route("api/profile-catalog")]
public sealed class ProfileCatalogController(ProfileCatalogService service) : ControllerBase
{
    /// <summary>Read active and archived entries.</summary>
    [HttpGet]
    public Task<ProfileCatalogDto?> Get(CancellationToken ct) => service.ReadAsync(ct);

    /// <summary>Commit a revision.</summary>
    [HttpPut]
    [RequestSizeLimit(1024 * 1024)]
    public Task<ProfileCatalogDto> Save(ProfileCatalogDto request, CancellationToken ct) => service.SaveAsync(request, ct);
}
