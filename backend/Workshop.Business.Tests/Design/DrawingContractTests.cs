using System.Numerics;
using System.Text.Json.Nodes;
using Workshop.Business.Design;
using Workshop.Business.Tests.Persistence;

var checks = new (string Name, Action Run)[]
{
    (nameof(ReadLegacyPrecision), ReadLegacyPrecision), (nameof(DerivePartialDivider), DerivePartialDivider),
    (nameof(ValidateConstraints), ValidateConstraints), (nameof(ValidateAssemblies), ValidateAssemblies),
    (nameof(CheckDrawingPresets), CheckDrawingPresets),
    (nameof(RejectInvalidContract), RejectInvalidContract),
};
foreach (var (name, run) in checks)
{
    run();
    Console.WriteLine($"PASS {name}");
}
Console.WriteLine($"Passed {checks.Length} drawing contract checks.");
await RepositoryInterfaceChecks.RunAsync();
await PersistenceConflictChecks.RunAsync();
await DrawingDraftReadChecks.RunAsync();

static void CheckDrawingPresets()
{
    var document = Fixture("v2-partial-divider")["design"]!;
    document["profileSlot"] = 3;
    document["glassMm"] = 24;
    var json = LayoutReader.WriteV2(ReadDesign(document).Design);
    var restored = ((V2Layout)LayoutReader.Read(json)).Design;
    Equal(3, restored.ProfileSlot!.Value, "profile slot");
    Equal(24, restored.GlassMm!.Value, "glass thickness");
    document["profileSlot"] = 12;
    Equal(12, ReadDesign(document).Design.ProfileSlot!.Value, "last profile slot");
    document["profileSlot"] = 13;
    Reject(document.ToJsonString(), "INVALID_CONTRACT");
    document["profileSlot"] = 1;
    document["glassMm"] = 11;
    Reject(document.ToJsonString(), "INVALID_CONTRACT");
}

static void ReadLegacyPrecision()
{
    var fixture = Fixture("v1-precision");
    var extent = fixture["extent"]!;
    var layout = fixture["layout"]!;
    var expected = fixture["expected"]!;
    var original = new LegacyExtent(extent["widthCm"]!.GetValue<decimal>(), extent["heightCm"]!.GetValue<decimal>());
    var result = (LegacyLayout)LayoutReader.Read(layout.ToJsonString(), original);
    Equal(1, result.SchemaVersion, "legacy version");
    SequenceEqual(layout["verticalDividers"]!.AsArray().Select(node => node!.GetValue<decimal>()),
        result.VerticalDividers, "original percentages");
    SequenceEqual(expected["verticalDividersTicks"]!.AsArray().Select(node => node!.GetValue<long>()),
        result.VerticalDividersTicks, "exact vertical positions");
    SequenceEqual(expected["horizontalDividersTicks"]!.AsArray().Select(node => node!.GetValue<long>()),
        result.HorizontalDividersTicks, "exact horizontal positions");
    Equal(expected["sectionCount"]!.GetValue<int>(), result.Measurements.SectionCount, "grid sections");
    Reject(layout.ToJsonString(), "INVALID_LEGACY", legacyExtent: new LegacyExtent(123.451m, 100m));
}

static void DerivePartialDivider()
{
    var fixture = Fixture("v2-partial-divider");
    var expected = fixture["expected"]!;
    var document = fixture["design"]!;
    var result = ReadDesign(document);
    var geometry = result.Geometry;
    Equal(expected["perimeterTicks"]!.GetValue<long>(), geometry.Measurements.PerimeterTicks, "perimeter");
    Equal(expected["dividerLengthTicks"]!.GetValue<long>(), geometry.Measurements.DividerLengthTicks, "divider lengths");
    Equal(BigInteger.Parse(expected["areaSquareTicks"]!.GetValue<string>()), geometry.Measurements.AreaSquareTicks, "area");
    Equal(expected["sectionCount"]!.GetValue<int>(), geometry.Measurements.SectionCount, "terminal sections");
    foreach (var item in expected["sections"]!.AsArray())
    {
        string id = item!["id"]!.GetValue<string>();
        var actual = geometry.Sections.Single(section => section.Id == id).Bounds;
        Equal(item["widthTicks"]!.GetValue<long>(), actual.WidthTicks, id + " width");
        Equal(item["heightTicks"]!.GetValue<long>(), actual.HeightTicks, id + " height");
    }
    var partial = expected["partialDivider"]!;
    var divider = geometry.Dividers.Single(item => item.Id == partial["id"]!.GetValue<string>());
    Equal("right", divider.SectionId, "parent of partial divider");
    Equal(partial["axis"]!.GetValue<string>(), divider.Axis, "partial divider axis");
    Equal(partial["coordinateTicks"]!.GetValue<long>(), divider.CoordinateTicks, "partial divider coordinate");
    Equal(partial["startTicks"]!.GetValue<long>(), divider.StartTicks, "partial divider start");
    Equal(partial["endTicks"]!.GetValue<long>(), divider.EndTicks, "partial divider end");
    string encoded = LayoutReader.WriteV2(result.Design);
    Equal(true, JsonNode.DeepEquals(document, JsonNode.Parse(encoded)), "V2 JSON round trip");
    Equal(geometry.Measurements, ((V2Layout)LayoutReader.Read(encoded)).Geometry.Measurements, "round-trip measurements");
}

static void ValidateConstraints()
{
    var fixture = Fixture("invalid-alignment");
    var document = fixture["design"]!;
    var expected = fixture["expected"]!;
    Reject(document.ToJsonString(), expected["code"]!.GetValue<string>(), expected["elementId"]!.GetValue<string>());

    var children = document["root"]!["children"]!.AsArray();
    var bottom = children[1]!.DeepClone();
    bottom["dividers"]![0]!["offsetTicks"] = 30_000_000;
    var wrap = JsonNode.Parse("""
        { "kind": "split", "id": "bottom-wrap", "axis": "x",
          "dividers": [{ "id": "offset-origin", "offsetTicks": 10000000 }],
          "children": [{ "kind": "leaf", "id": "notch", "assembly": null }] }
        """)!;
    wrap["children"]!.AsArray().Add(bottom);
    children[1] = wrap;
    var divider = ReadDesign(document).Geometry.Dividers.Single(item => item.Id == "v-bottom");
    Equal(40_000_000L, divider.CoordinateTicks, "frame coordinate despite shifted section origin");

    var members = document["alignmentGroups"]![0]!["dividerIds"]!.AsArray();
    members[1] = "h";
    Reject(document.ToJsonString(), "INVALID_ALIGNMENT", "group");
    members[1] = "missing";
    Reject(document.ToJsonString(), "INVALID_ALIGNMENT", "group");
    members[1] = "v-bottom";
    children[0]!["children"]![0]!["fixedSpan"]!["x"] = 40_000_001;
    Reject(document.ToJsonString(), "INVALID_FIXED_SPAN", "top-left");
}

static void ValidateAssemblies()
{
    var document = Fixture("v2-partial-divider")["design"]!;
    var children = document["root"]!["children"]!;
    var swing = children[0]!["assembly"]!;
    swing["panels"] = JsonNode.Parse("""
        [
          { "panel": { "id": "tilt", "kind": "tilt", "pivotEdge": "bottom", "swing": "inward" },
            "startTicks": 0, "endTicks": 50000000 },
          { "panel": { "id": "tilt-turn", "kind": "tiltTurn", "hingeEdge": "right", "tiltPivotEdge": "top",
                       "turnSwing": "outward", "tiltSwing": "inward" },
            "startTicks": 50000000, "endTicks": 140000000 }
        ]
        """);
    var assembly = (SwingAssembly)((LeafSection)((SplitSection)ReadDesign(document).Design.Root).Children[0]).Assembly!;
    Equal("y", assembly.Axis, "placement axis");
    Equal("right", ((TiltTurnSash)assembly.Panels[1].Panel).HingeEdge, "independent hinge edge");

    var second = children[1]!["children"]![1]!["assembly"]!["panels"]![1]!;
    second["panel"]!["trackId"] = "missing";
    Reject(document.ToJsonString(), "INVALID_ASSEMBLY", "sash1");
    second["panel"]!["trackId"] = "back";
    Reject(document.ToJsonString(), "INVALID_ASSEMBLY", "sash1");
    second["panel"]!["trackId"] = "front";
    second["startTicks"] = 65_000_000;
    Reject(document.ToJsonString(), "INVALID_ASSEMBLY", "sash1");
}

static void RejectInvalidContract()
{
    var document = JsonNode.Parse("""
        { "schemaVersion": 2, "unit": "mm", "kind": "window",
          "extent": { "widthTicks": 10000000000, "heightTicks": 10000000000 },
          "root": { "kind": "leaf", "id": "frame", "assembly": null }, "alignmentGroups": [] }
        """)!;
    Equal(BigInteger.Pow(10, 20), ReadDesign(document).Geometry.Measurements.AreaSquareTicks, "maximum frame area");
    string json = document.ToJsonString();
    Reject(json.Replace("10000000000", "10000000000.00000000001"), "INVALID_CONTRACT");
    Reject(json.Replace("\"assembly\":null", "\"unknown\":null"), "INVALID_CONTRACT");
    Reject(json.Replace("\"assembly\":null", "\"assembly\":null,\"assembly\":null"), "INVALID_CONTRACT");
    Reject(json.Replace(",\"assembly\":null", ""), "INVALID_CONTRACT");
    document["schemaVersion"] = 3;
    Reject(document.ToJsonString(), "UNSUPPORTED_VERSION");
    document["schemaVersion"] = 2;
    document["extent"]!["widthTicks"] = 10001;
    Reject(document.ToJsonString(), "INVALID_FRAME");
    document["root"]!["id"] = new string('ا', 131_072);
    Reject(document.ToJsonString(), "LIMIT_EXCEEDED");
}

static JsonNode Fixture(string name) =>
    JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", name + ".json")))!;

static V2Layout ReadDesign(JsonNode document) => (V2Layout)LayoutReader.Read(document.ToJsonString());

static void Reject(string json, string code, string? elementId = null, LegacyExtent? legacyExtent = null)
{
    try
    {
        LayoutReader.Read(json, legacyExtent);
    }
    catch (DesignException exception)
    {
        Equal(code, exception.Code, "validation code");
        Equal(elementId, exception.ElementId, "validation element ID");
        return;
    }
    throw new InvalidOperationException($"Expected rejection with {code}.");
}

static void Equal<T>(T expected, T actual, string label)
{
    if (!EqualityComparer<T>.Default.Equals(expected, actual))
        throw new InvalidOperationException($"{label}: expected {expected}, got {actual}.");
}

static void SequenceEqual<T>(IEnumerable<T> expected, IEnumerable<T> actual, string label)
{
    if (!expected.SequenceEqual(actual))
        throw new InvalidOperationException($"{label}: expected [{string.Join(", ", expected)}], got [{string.Join(", ", actual)}].");
}
