using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Workshop.Business;

namespace Workshop.Api;

internal sealed class WorkshopExceptionHandler(ProblemDetailsFactory problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken cancellationToken)
    {
        var status = exception switch
        {
            MissingResourceException => StatusCodes.Status404NotFound,
            InvalidWorkshopRequestException => StatusCodes.Status400BadRequest,
            PersistenceConflictException => StatusCodes.Status409Conflict,
            _ => 0
        };
        if (status == 0)
            return false;

        var problem = problemDetails.CreateProblemDetails(http, status, detail: exception.Message);
        await Results.Problem(problem).ExecuteAsync(http);
        return true;
    }
}
