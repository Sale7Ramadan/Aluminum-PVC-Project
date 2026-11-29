namespace Workshop.Business.Design;

/// <summary>Physical units and exact conversions shared by the two layout versions.</summary>
public static class DesignUnits
{
    /// <summary>The number of ticks in one millimetre.</summary>
    public const long TicksPerMm = 100_000;

    /// <summary>The number of ticks in one centimetre.</summary>
    public const long TicksPerCm = 10 * TicksPerMm;

    /// <summary>The 0.01 cm increment used by external frame dimensions.</summary>
    public const long FrameStepTicks = TicksPerCm / 100;

    /// <summary>The largest frame span, equivalent to 10000 cm.</summary>
    public const long MaxFrameTicks = 10_000 * TicksPerCm;

    internal static bool IsFrameSpan(long value) =>
        value >= FrameStepTicks && value <= MaxFrameTicks && value % FrameStepTicks == 0;

    internal static int? ExactHundredths(decimal value, decimal max)
    {
        if (value < 0 || value > max)
            return null;

        decimal scaled = value * 100;
        return decimal.Truncate(scaled) == scaled ? (int)scaled : null;
    }

    internal static long LegacyPosition(long frameTicks, int percentageHundredths) =>
        frameTicks / FrameStepTicks * percentageHundredths;
}
