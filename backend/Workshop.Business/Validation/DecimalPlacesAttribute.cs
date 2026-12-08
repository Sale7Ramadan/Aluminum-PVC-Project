// الهدف: تعريف التحقق المشترك من دقة الحقول العشرية في الطلبات.
// Purpose: Define shared decimal precision validation for request fields.

using System.ComponentModel.DataAnnotations;

namespace Workshop.Business;

/// <summary>Rejects decimal input beyond the precision the feature supports.</summary>
/// <param name="places">Maximum count of meaningful decimal places.</param>
[AttributeUsage(AttributeTargets.Property)]
public sealed class DecimalPlacesAttribute(int places) : ValidationAttribute("The value has too many decimal places.")
{
    /// <inheritdoc />
    public override bool IsValid(object? value) => value is not decimal number || decimal.Round(number, places) == number;
}
