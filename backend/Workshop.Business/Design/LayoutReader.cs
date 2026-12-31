using System.Numerics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Workshop.Business.Design;

/// <summary>The existing external dimensions for a historical layout.</summary>
public sealed record LegacyExtent(decimal WidthCm, decimal HeightCm);

/// <summary>A decoded layout identified by its schema version.</summary>
public abstract record ReadLayout(int SchemaVersion);

/// <summary>Original V1 division percentages and their exact positions and nominal measurements.</summary>
public sealed record LegacyLayout(
    decimal[] VerticalDividers, decimal[] HorizontalDividers, long[] VerticalDividersTicks,
    long[] HorizontalDividersTicks, NominalMeasurements Measurements) : ReadLayout(1);

/// <summary>A validated V2 document and its derived geometry.</summary>
public sealed record V2Layout(DesignV2 Design, DesignGeometry Geometry) : ReadLayout(2);

/// <summary>Reads layout documents independently of HTTP, persistence and pricing.</summary>
public static class LayoutReader
{
    private const int MaxJsonBytes = 256 * 1024;
    private const int MaxJsonDepth = 128;
    private const long MaxSafeInteger = 9_007_199_254_740_991;
    private static readonly JsonSerializerOptions ContractOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
        AllowOutOfOrderMetadataProperties = true,
        MaxDepth = MaxJsonDepth,
    };

    /// <summary>Projects a historical layout or validates a V2 design and its geometry.</summary>
    public static ReadLayout Read(string json, LegacyExtent? legacyExtent = null)
    {
        if (json.Length > MaxJsonBytes || Encoding.UTF8.GetByteCount(json) > MaxJsonBytes)
            throw new DesignException("LIMIT_EXCEEDED");

        try
        {
            using var document = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = MaxJsonDepth });
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                throw new DesignException("INVALID_CONTRACT");
            if (!root.TryGetProperty("schemaVersion", out var schemaVersion))
                return ReadLegacy(root, legacyExtent);

            CheckV2Tokens(root);
            if (schemaVersion.ValueKind != JsonValueKind.Number || !schemaVersion.TryGetInt64(out long version))
                throw new DesignException("INVALID_CONTRACT");
            if (version != 2)
                throw new DesignException("UNSUPPORTED_VERSION");

            var design = root.Deserialize<DesignV2>(ContractOptions) ?? throw new DesignException("INVALID_CONTRACT");
            return new V2Layout(design, DesignValidator.Validate(design));
        }
        catch (JsonException exception)
        {
            throw new DesignException("INVALID_CONTRACT", inner: exception);
        }
    }

    /// <summary>Serializes a validated V2 design using the common JSON contract.</summary>
    public static string WriteV2(DesignV2 design)
    {
        DesignValidator.Validate(design);
        var json = JsonSerializer.Serialize(design, ContractOptions);
        if (Encoding.UTF8.GetByteCount(json) > MaxJsonBytes)
            throw new DesignException("LIMIT_EXCEEDED");
        return json;
    }

    private static void CheckV2Tokens(JsonElement value)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.Number:
                if (!value.TryGetInt64(out long number) || number is < -MaxSafeInteger or > MaxSafeInteger)
                    throw new DesignException("INVALID_CONTRACT");
                break;
            case JsonValueKind.Array:
                foreach (var item in value.EnumerateArray())
                    CheckV2Tokens(item);
                break;
            case JsonValueKind.Object:
                var names = new HashSet<string>(StringComparer.Ordinal);
                foreach (var property in value.EnumerateObject())
                {
                    if (!names.Add(property.Name) ||
                        property.Value.ValueKind == JsonValueKind.Null && property.Name is "fixedSpan" or "x" or "y" or "trackId")
                        throw new DesignException("INVALID_CONTRACT");
                    // Material dimensions are decimal millimetres. Geometry stays in integer ticks.
                    if (property.Name is "glass" or "face" && property.Value.ValueKind == JsonValueKind.Number)
                    {
                        if (!property.Value.TryGetDecimal(out _)) throw new DesignException("INVALID_CONTRACT");
                        continue;
                    }
                    CheckV2Tokens(property.Value);
                }
                break;
        }
    }

    private static LegacyLayout ReadLegacy(JsonElement root, LegacyExtent? extent)
    {
        if (extent is null ||
            DesignUnits.ExactHundredths(extent.WidthCm, 10_000) is not int widthHundredths ||
            DesignUnits.ExactHundredths(extent.HeightCm, 10_000) is not int heightHundredths ||
            widthHundredths <= 0 || heightHundredths <= 0)
            throw new DesignException("INVALID_LEGACY");

        long width = widthHundredths * DesignUnits.FrameStepTicks;
        long height = heightHundredths * DesignUnits.FrameStepTicks;
        int[] vertical = ReadLegacyPercentages(root, "verticalDividers");
        int[] horizontal = ReadLegacyPercentages(root, "horizontalDividers");
        return new LegacyLayout(
            vertical.Select(value => value / 100m).ToArray(),
            horizontal.Select(value => value / 100m).ToArray(),
            vertical.Select(value => DesignUnits.LegacyPosition(width, value)).Order().ToArray(),
            horizontal.Select(value => DesignUnits.LegacyPosition(height, value)).Order().ToArray(),
            new NominalMeasurements(
                2 * (width + height),
                vertical.Length * height + horizontal.Length * width,
                (BigInteger)width * height,
                (vertical.Length + 1) * (horizontal.Length + 1)));
    }

    private static int[] ReadLegacyPercentages(JsonElement root, string propertyName)
    {
        if (!root.TryGetProperty(propertyName, out var input) ||
            input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > 20)
            throw new DesignException("INVALID_LEGACY");

        var positions = new List<int>();
        var seen = new HashSet<int>();
        foreach (var value in input.EnumerateArray())
        {
            if (value.ValueKind != JsonValueKind.Number || !value.TryGetDecimal(out decimal percentage) ||
                DesignUnits.ExactHundredths(percentage, 100) is not int position ||
                position is <= 0 or >= 10_000 || !seen.Add(position))
                throw new DesignException("INVALID_LEGACY");
            positions.Add(position);
        }
        return positions.ToArray();
    }
}
