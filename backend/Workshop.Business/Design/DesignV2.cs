using System.Text.Json.Serialization;

namespace Workshop.Business.Design;

/// <summary>A rectangular layout with physical coordinates viewed from inside.</summary>
public sealed record DesignV2(int SchemaVersion, string Unit, string Kind, Extent Extent, Section Root, AlignmentGroup[] AlignmentGroups,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? ProfileSlot = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? GlassMm = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ProfileSystem = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SystemSnapshot? WorkshopSystem = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Finish? Finish = null);

/// <summary>Optional workshop selections independent of nominal dimensions and pricing.</summary>
public sealed record Finish(string? Code = null, string? GlassRef = null, string? Colour = null, decimal? Glass = null, string? Tint = null,
    string? Handle = null, bool? Mesh = null, bool? Shutter = null, int? Profile = null, int? Bead = null, string? FinishName = null, string[]? Extras = null);

/// <summary>External dimensions in units of 1/100000 mm.</summary>
public sealed record Extent(long WidthTicks, long HeightTicks);

/// <summary>A structural divider positioned relative to the start of its owning section.</summary>
public sealed record Divider(string Id, long OffsetTicks,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Finish? Finish = null);

/// <summary>Required section spans by axis, in ticks.</summary>
public sealed record FixedSpan(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? X = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? Y = null);

/// <summary>Same-axis structural dividers constrained to a common physical coordinate.</summary>
public sealed record AlignmentGroup(string Id, string Axis, string[] DividerIds, string Source);

/// <summary>A rectangle in the recursive layout.</summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(LeafSection), "leaf")]
[JsonDerivedType(typeof(SplitSection), "split")]
public abstract record Section(
    string Id,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] FixedSpan? FixedSpan);

/// <summary>A terminal rectangle that can have an opening assembly.</summary>
public sealed record LeafSection(string Id, Assembly? Assembly, FixedSpan? FixedSpan = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Finish? Finish = null) : Section(Id, FixedSpan);

/// <summary>A rectangle divided along one axis with children in physical order.</summary>
public sealed record SplitSection(string Id, string Axis, Divider[] Dividers, Section[] Children, FixedSpan? FixedSpan = null)
    : Section(Id, FixedSpan);

/// <summary>Profile as originally chosen for a drawing.</summary>
public sealed record ProfileSnapshot(string Code, int Shape, decimal? Face);

/// <summary>Role assignments independent of future catalogue changes.</summary>
public sealed record SystemSnapshot(string Name, ProfileSnapshot Frame, ProfileSnapshot Divider,
    ProfileSnapshot Sash, ProfileSnapshot Sliding, ProfileSnapshot Bead);
