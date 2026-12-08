// الهدف: الحفاظ على مُعرّفات نماذج OpenAPI المنشورة عند تغيير أسماء كلاسات العقود.
// Purpose: Preserve published OpenAPI schema IDs when DTO types are renamed.

using Swashbuckle.AspNetCore.SwaggerGen;
using Workshop.Business.DTO;

namespace Workshop.Api.OpenApi;

internal static class DtoSchemaIds
{
    private static readonly Dictionary<Type, string> PublishedIds = new()
    {
        [typeof(CustomerResponse)] = "CustomerDto",
        [typeof(ItemResponse)] = "ItemDto",
        [typeof(MaterialLineResponse)] = "MaterialLineDto",
        [typeof(MaterialResponse)] = "MaterialDto",
        [typeof(MaterialSelectionRequest)] = "MaterialSelection",
        [typeof(PaymentResponse)] = "PaymentDto",
        [typeof(ProjectDetailsResponse)] = "ProjectDetailsDto",
        [typeof(ProjectResponse)] = "ProjectDto",
        [typeof(ProjectTotalsResponse)] = "ProjectTotalsDto",
    };

    internal static void Configure(SwaggerGenOptions options)
    {
        var defaultSchemaId = options.SchemaGeneratorOptions.SchemaIdSelector;
        options.CustomSchemaIds(type => PublishedIds.TryGetValue(type, out var publishedId) ? publishedId : defaultSchemaId(type));
    }
}
