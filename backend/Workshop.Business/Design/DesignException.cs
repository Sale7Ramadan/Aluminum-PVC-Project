namespace Workshop.Business.Design;

/// <summary>A contract or geometry failure with a stable code and optional affected element.</summary>
public sealed class DesignException(string code, string? elementId = null, Exception? inner = null)
    : Exception(elementId is null ? code : $"{code}: {elementId}", inner)
{
    /// <summary>The shared validation code.</summary>
    public string Code { get; } = code;

    /// <summary>The identifier of the affected element when available.</summary>
    public string? ElementId { get; } = elementId;

    internal static void RegisterId(HashSet<string> ids, string id)
    {
        if (string.IsNullOrWhiteSpace(id))
            throw new DesignException("INVALID_CONTRACT");
        if (!ids.Add(id))
            throw new DesignException("DUPLICATE_ID", id);
    }
}
