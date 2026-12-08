namespace Workshop.Business;

/// <summary>Indicates that a resource was absent or outside the requested project.</summary>
/// <param name="message">Localized description of the missing resource.</param>
public sealed class MissingResourceException(string message) : Exception(message);

/// <summary>Indicates a request that breaks a pricing or data integrity rule.</summary>
/// <param name="message">Localized explanation of how the input should be corrected.</param>
public sealed class InvalidWorkshopRequestException(string message) : Exception(message);

/// <summary>Records an expected conflict while saving workshop data.</summary>
/// <param name="message">Conflict explanation.</param>
/// <param name="innerException">Original persistence exception, when one was raised.</param>
public sealed class PersistenceConflictException(string message, Exception? innerException = null) : Exception(message, innerException);
