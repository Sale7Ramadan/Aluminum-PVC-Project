namespace Workshop.Business.Design;

/// <summary>Independently checks a V2 design and derives nominal geometry on the server.</summary>
public static class DesignValidator
{
    private const int MaxAlignmentGroups = 64;

    /// <summary>Checks all structural and geometric constraints, returning the same geometry used for validation.</summary>
    public static DesignGeometry Validate(DesignV2 design)
    {
        if (design.SchemaVersion != 2)
            throw new DesignException("UNSUPPORTED_VERSION");
        if (design.Unit != "mm" || design.Kind is not ("window" or "door"))
            throw new DesignException("INVALID_CONTRACT");
        if (design.WorkshopSystem is { } system)
        {
            if (string.IsNullOrWhiteSpace(system.Name) || system.Name.Length > 48)
                throw new DesignException("INVALID_CONTRACT");
            foreach (var p in new[] { system.Frame, system.Divider, system.Sash, system.Sliding, system.Bead })
            {
                if (p is null || string.IsNullOrWhiteSpace(p.Code) || p.Code.Length > 48 ||
                    p.Shape is < 1 or > 12 || p.Face is <= 0 or > 1000)
                    throw new DesignException("INVALID_CONTRACT");
            }
        }
        if (design.ProfileSystem is not (null or "light" or "wide" or "pvc"))
            throw new DesignException("INVALID_CONTRACT");
        if (design.ProfileSlot is < 1 or > 12 || design.GlassMm is not (null or 6 or 8 or 10 or 12 or 20 or 24 or 40))
            throw new DesignException("INVALID_CONTRACT");
        if (design.AlignmentGroups.Length > MaxAlignmentGroups)
            throw new DesignException("LIMIT_EXCEEDED");

        var geometry = DesignGeometry.Derive(design);
        var bounds = geometry.Sections.ToDictionary(section => section.Id, section => section.Bounds, StringComparer.Ordinal);
        var dividers = geometry.Dividers.ToDictionary(divider => divider.Id, StringComparer.Ordinal);
        var ids = new HashSet<string>(bounds.Keys.Concat(dividers.Keys), StringComparer.Ordinal);
        var grouped = new HashSet<string>(StringComparer.Ordinal);

        foreach (var group in design.AlignmentGroups)
        {
            if (group is null || group.Axis is not ("x" or "y") || group.Source is not ("manual" or "fullSpan") ||
                group.DividerIds.Any(id => id is null))
                throw new DesignException("INVALID_CONTRACT");
            DesignException.RegisterId(ids, group.Id);

            int minimumMembers = group.Source == "manual" ? 2 : 1;
            if (group.DividerIds.Length < minimumMembers || !dividers.TryGetValue(group.DividerIds[0], out var anchor))
                throw new DesignException("INVALID_ALIGNMENT", group.Id);
            foreach (string id in group.DividerIds)
            {
                if (!dividers.TryGetValue(id, out var divider) || !grouped.Add(id) ||
                    divider.Axis != group.Axis || divider.CoordinateTicks != anchor.CoordinateTicks)
                    throw new DesignException("INVALID_ALIGNMENT", group.Id);
            }
        }

        ValidateFinish(design.Finish);
        Visit(design.Root);
        return geometry;

        void Visit(Section section)
        {
            if (section is SplitSection split)
            {
                foreach (var bar in split.Dividers) ValidateFinish(bar.Finish);
                foreach (var child in split.Children)
                    Visit(child);
            }
            else if (section is LeafSection leaf)
            {
                ValidateFinish(leaf.Finish);
                if (leaf.Assembly is { } assembly) ValidateAssembly(assembly, bounds[section.Id], ids);
            }
        }
    }

    private static void ValidateFinish(Finish? value)
    {
        if (value is null) return;
        if (value.Profile is < 1 or > 12 || value.Bead is < 1 or > 12)
            throw new DesignException("INVALID_CONTRACT");
        if (value.GlassRef?.Length > 48 || value.Code?.Length > 48 || value.Colour?.Length > 48 || value.Handle?.Length > 48 ||
            value.Tint?.Length > 48 || value.Glass is <= 0 or > 200 || value.FinishName?.Length > 48 ||
            value.Extras?.Length > 64 || value.Extras?.Any(v => string.IsNullOrWhiteSpace(v) || v.Length > 80) == true)
            throw new DesignException("INVALID_CONTRACT");
    }

    private static void ValidateAssembly(Assembly assembly, Bounds bounds, HashSet<string> ids)
    {
        DesignException.RegisterId(ids, assembly.Id);
        if (assembly is FixedAssembly fixedAssembly)
        {
            if (fixedAssembly.Panel is not FixedPanel { TrackId: null } fixedPanel)
                throw new DesignException("INVALID_ASSEMBLY", fixedAssembly.Panel.Id);
            ValidateFinish(fixedPanel.Finish);
            DesignException.RegisterId(ids, fixedPanel.Id);
            return;
        }

        switch (assembly)
        {
            case SwingAssembly swing:
                ValidatePlacements(swing.Id, swing.Axis, swing.Panels, bounds, ids, null);
                if (swing.FoldSide is not null &&
                    (swing.FoldSide is not ("left" or "right") || swing.Axis != "x" || swing.Panels.Length < 2 ||
                     swing.Panels.Any(p => p.Panel is not HingedSash { HingeEdge: "left" or "right" })))
                    throw new DesignException("INVALID_ASSEMBLY", swing.Id);
                break;
            case SlidingAssembly sliding:
                var trackEnds = new Dictionary<string, long>(StringComparer.Ordinal);
                foreach (var track in sliding.Tracks)
                {
                    if (track is null)
                        throw new DesignException("INVALID_CONTRACT");
                    DesignException.RegisterId(ids, track.Id);
                    trackEnds.Add(track.Id, 0);
                }
                if (trackEnds.Count == 0)
                    throw new DesignException("INVALID_ASSEMBLY", sliding.Id);
                ValidatePlacements(sliding.Id, sliding.Axis, sliding.Panels, bounds, ids, trackEnds);
                break;
            default:
                throw new DesignException("INVALID_CONTRACT");
        }
    }

    private static void ValidatePlacements(
        string assemblyId, string axis, PanelPlacement[] placements, Bounds bounds,
        HashSet<string> ids, Dictionary<string, long>? trackEnds)
    {
        if (axis is not ("x" or "y"))
            throw new DesignException("INVALID_CONTRACT");

        bool sliding = trackEnds is not null;
        long span = bounds.SpanOn(axis);
        long previousStart = 0;
        long covered = 0;
        bool hasMovablePanel = false;
        foreach (var placement in placements)
        {
            if (placement is null)
                throw new DesignException("INVALID_CONTRACT");
            (var panel, long start, long end) = placement;
            ValidateOpening(panel);
            ValidateFinish(panel.Finish);
            DesignException.RegisterId(ids, panel.Id);

            if (panel is not FixedPanel && sliding != (panel is SlidingSash) ||
                start < previousStart || end <= start || end > span ||
                start > covered || (!sliding && start != covered))
                throw new DesignException("INVALID_ASSEMBLY", panel.Id);

            string? trackId = panel switch
            {
                FixedPanel fixedPanel => fixedPanel.TrackId,
                SlidingSash sash => sash.TrackId,
                _ => null,
            };
            if (trackId is not null)
            {
                if (trackEnds is null || !trackEnds.TryGetValue(trackId, out long previousEnd) || start < previousEnd)
                    throw new DesignException("INVALID_ASSEMBLY", panel.Id);
                trackEnds[trackId] = end;
            }

            hasMovablePanel |= panel is not FixedPanel;
            previousStart = start;
            covered = Math.Max(covered, end);
        }

        if (!hasMovablePanel || covered != span)
            throw new DesignException("INVALID_ASSEMBLY", assemblyId);
    }

    private static void ValidateOpening(Panel panel)
    {
        bool valid = panel switch
        {
            FixedPanel => true,
            SlidingSash sash => sash.Direction is "negative" or "positive" or "both",
            HingedSash sash => IsEdge(sash.HingeEdge) && IsSwing(sash.Swing),
            TiltSash sash => IsEdge(sash.PivotEdge) && IsSwing(sash.Swing),
            TiltTurnSash sash => IsEdge(sash.HingeEdge) && IsEdge(sash.TiltPivotEdge) &&
                IsSwing(sash.TurnSwing) && IsSwing(sash.TiltSwing),
            _ => false,
        };
        if (!valid)
            throw new DesignException("INVALID_CONTRACT");
    }

    private static bool IsEdge(string edge) => edge is "left" or "right" or "top" or "bottom";
    private static bool IsSwing(string swing) => swing is "inward" or "outward";
}
