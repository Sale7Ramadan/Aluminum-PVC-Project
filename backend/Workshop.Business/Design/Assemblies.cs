using System.Text.Json.Serialization;

namespace Workshop.Business.Design;

/// <summary>A configuration of panels inside one terminal section.</summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(FixedAssembly), "fixed")]
[JsonDerivedType(typeof(SwingAssembly), "swing")]
[JsonDerivedType(typeof(SlidingAssembly), "sliding")]
public abstract record Assembly(string Id);

/// <summary>One fixed panel occupying a whole section.</summary>
public sealed record FixedAssembly(string Id, Panel Panel) : Assembly(Id);

/// <summary>Fixed and opening panels distributed along one axis.</summary>
public sealed record SwingAssembly(string Id, string Axis, PanelPlacement[] Panels,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FoldSide = null) : Assembly(Id);

/// <summary>Sliding and fixed panels distributed along one axis with ordered tracks.</summary>
public sealed record SlidingAssembly(string Id, string Axis, Track[] Tracks, PanelPlacement[] Panels) : Assembly(Id);

/// <summary>A panel interval in the closed position, relative to the start of the assembly axis.</summary>
public sealed record PanelPlacement(Panel Panel, long StartTicks, long EndTicks);

/// <summary>One sliding track, ordered by depth within its assembly.</summary>
public sealed record Track(string Id);

/// <summary>A fixed panel or an operable sash.</summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(FixedPanel), "fixed")]
[JsonDerivedType(typeof(HingedSash), "hinged")]
[JsonDerivedType(typeof(TiltSash), "tilt")]
[JsonDerivedType(typeof(TiltTurnSash), "tiltTurn")]
[JsonDerivedType(typeof(SlidingSash), "sliding")]
public abstract record Panel(string Id)
{
    /// <summary>Selections belonging to this individual panel.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public Finish? Finish { get; init; }
}

/// <summary>A stationary panel that can belong to a sliding track.</summary>
public sealed record FixedPanel(
    string Id,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? TrackId = null) : Panel(Id);

/// <summary>A hinged sash with its hinge edge and movement relative to the interior.</summary>
public sealed record HingedSash(string Id, string HingeEdge, string Swing) : Panel(Id);

/// <summary>A tilt sash with its pivot edge and movement relative to the interior.</summary>
public sealed record TiltSash(string Id, string PivotEdge, string Swing) : Panel(Id);

/// <summary>A sash with independently specified turn and tilt openings.</summary>
public sealed record TiltTurnSash(string Id, string HingeEdge, string TiltPivotEdge, string TurnSwing, string TiltSwing) : Panel(Id);

/// <summary>A sash moving along one track, in coordinates of the assembly axis.</summary>
public sealed record SlidingSash(string Id, string TrackId, string Direction) : Panel(Id);
