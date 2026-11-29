using System.Numerics;

namespace Workshop.Business.Design;

/// <summary>The physical bounds of a section, measured from the top left of the frame.</summary>
public sealed record Bounds(long LeftTicks, long TopTicks, long WidthTicks, long HeightTicks)
{
    internal long SpanOn(string axis) => axis == "x" ? WidthTicks : HeightTicks;
}

/// <summary>Derived bounds of a section identified by its document ID.</summary>
public sealed record SectionGeometry(string Id, Bounds Bounds);

/// <summary>A structural divider in frame coordinates, with endpoints along the other axis.</summary>
public sealed record DividerGeometry(string Id, string SectionId, string Axis, long CoordinateTicks, long StartTicks, long EndTicks);

/// <summary>Nominal measurements shared by the two layout versions.</summary>
public sealed record NominalMeasurements(long PerimeterTicks, long DividerLengthTicks, BigInteger AreaSquareTicks, int SectionCount);

/// <summary>Derived geometry and nominal measurements of a V2 layout.</summary>
public sealed record DesignGeometry(SectionGeometry[] Sections, DividerGeometry[] Dividers, NominalMeasurements Measurements)
{
    internal const int MaxSectionDepth = 16;
    internal const int MaxSections = 256;

    internal static DesignGeometry Derive(DesignV2 design)
    {
        (long width, long height) = design.Extent;
        if (!DesignUnits.IsFrameSpan(width) || !DesignUnits.IsFrameSpan(height))
            throw new DesignException("INVALID_FRAME");

        var sections = new List<SectionGeometry>();
        var dividers = new List<DividerGeometry>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        int sectionCount = 0;
        Visit(design.Root, new Bounds(0, 0, width, height), 1);

        var measurements = new NominalMeasurements(
            2 * (width + height),
            dividers.Sum(divider => divider.EndTicks - divider.StartTicks),
            (BigInteger)width * height,
            sectionCount);
        return new DesignGeometry(sections.ToArray(), dividers.ToArray(), measurements);

        void Visit(Section? section, Bounds bounds, int depth)
        {
            if (section is null)
                throw new DesignException("INVALID_CONTRACT");
            if (depth > MaxSectionDepth || sections.Count >= MaxSections)
                throw new DesignException("LIMIT_EXCEEDED", section.Id);
            DesignException.RegisterId(ids, section.Id);
            sections.Add(new SectionGeometry(section.Id, bounds));

            if (section.FixedSpan?.X is long fixedX && fixedX != bounds.WidthTicks ||
                section.FixedSpan?.Y is long fixedY && fixedY != bounds.HeightTicks)
                throw new DesignException("INVALID_FIXED_SPAN", section.Id);
            if (section is LeafSection)
            {
                sectionCount++;
                return;
            }
            if (section is not SplitSection split || split.Axis is not ("x" or "y"))
                throw new DesignException("INVALID_CONTRACT");
            if (split.Dividers.Length == 0 || split.Children.Length != split.Dividers.Length + 1)
                throw new DesignException("INVALID_SPLIT", split.Id);
            if (split.Children.Length > MaxSections - sections.Count)
                throw new DesignException("LIMIT_EXCEEDED", split.Id);

            bool vertical = split.Axis == "x";
            long span = bounds.SpanOn(split.Axis);
            long origin = vertical ? bounds.LeftTicks : bounds.TopTicks;
            long start = vertical ? bounds.TopTicks : bounds.LeftTicks;
            long end = start + (vertical ? bounds.HeightTicks : bounds.WidthTicks);
            long previous = 0;

            foreach (var divider in split.Dividers)
            {
                if (divider is null)
                    throw new DesignException("INVALID_CONTRACT");
                DesignException.RegisterId(ids, divider.Id);
                if (divider.OffsetTicks <= previous || divider.OffsetTicks >= span)
                    throw new DesignException("INVALID_DIVIDER", divider.Id);
                dividers.Add(new DividerGeometry(divider.Id, split.Id, split.Axis, origin + divider.OffsetTicks, start, end));
                previous = divider.OffsetTicks;
            }

            previous = 0;
            for (int index = 0; index < split.Children.Length; index++)
            {
                long next = index < split.Dividers.Length ? split.Dividers[index].OffsetTicks : span;
                var childBounds = vertical
                    ? bounds with { LeftTicks = origin + previous, WidthTicks = next - previous }
                    : bounds with { TopTicks = origin + previous, HeightTicks = next - previous };
                Visit(split.Children[index], childBounds, depth + 1);
                previous = next;
            }
        }
    }
}
