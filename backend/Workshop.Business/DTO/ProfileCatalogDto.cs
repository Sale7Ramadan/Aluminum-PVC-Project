// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
namespace Workshop.Business.DTO;

/// <summary>Profile dimensions in millimetres, weight in kg/m and stock length in metres.</summary>
public record ProfileEntry(string Code, string Name, int Shape, decimal? Face, decimal? Depth,
    decimal? Wall, decimal? Weight, decimal? Length, decimal? Price, bool Active);

/// <summary>Default profile codes by drawing role.</summary>
public record ProfileSystemEntry(string Name, string Material, string Frame, string Divider, string Sash,
    string Sliding, string Bead, bool Active);

/// <summary>Revision and editable workshop lists.</summary>
public record ProfileCatalogDto(int Revision, ProfileEntry[] Profiles, ProfileSystemEntry[] Systems,
    SupplyEntry[]? Supplies = null);

/// <summary>Workshop stock specifications. Dimensions are in mm, mass in kg/m and bar length in m.</summary>
public record SupplyEntry(string Kind, string Name, string Unit, decimal? Price, bool Active,
    string? Code, string? Notes, string? Color, decimal? Thickness, decimal? Width, decimal? Height,
    decimal? Weight, decimal? Length);
