// الهدف: الحفاظ على معرّفات نماذج OpenAPI المنشورة بعد توضيح أسماء كلاسات العقود.
// Purpose: Preserve published OpenAPI schema IDs after clarifying the names of DTO types.

using Swashbuckle.AspNetCore.SwaggerGen;
using Workshop.Business.DTO.Customers;
using Workshop.Business.DTO.Items;
using Workshop.Business.DTO.Materials;
using Workshop.Business.DTO.Payments;
using Workshop.Business.DTO.Projects;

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
        [typeof(ProjectSummaryResponse)] = "ProjectDto",
        [typeof(ProjectTotalsResponse)] = "ProjectTotalsDto",
    };

    internal static void Configure(SwaggerGenOptions options)
    {
        var defaultSchemaId = options.SchemaGeneratorOptions.SchemaIdSelector;
        options.CustomSchemaIds(type => PublishedIds.TryGetValue(type, out var publishedId) ? publishedId : defaultSchemaId(type));
    }
}
