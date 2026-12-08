// الهدف: الحفاظ على معرّفات نماذج OpenAPI المنشورة بعد توضيح أسماء كلاسات العقود.
// Purpose: Preserve published OpenAPI schema IDs after clarifying the names of DTO types.

using Swashbuckle.AspNetCore.SwaggerGen;
using Workshop.Business.DTO.Customers;
using Workshop.Business.DTO.Materials;
using Workshop.Business.DTO.Payments;

namespace Workshop.Api.OpenApi;

internal static class DtoSchemaIds
{
    private static readonly Dictionary<Type, string> PublishedIds = new()
    {
        [typeof(CustomerResponse)] = "CustomerDto",
        [typeof(MaterialResponse)] = "MaterialDto",
        [typeof(PaymentResponse)] = "PaymentDto",
    };

    internal static void Configure(SwaggerGenOptions options)
    {
        var defaultSchemaId = options.SchemaGeneratorOptions.SchemaIdSelector;
        options.CustomSchemaIds(type => PublishedIds.TryGetValue(type, out var publishedId) ? publishedId : defaultSchemaId(type));
    }
}
