using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Workshop.Business;
using Workshop.Data;

namespace Workshop.Api;

internal sealed class WorkshopExceptionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken cancellationToken)
    {
        var status = exception switch
        {
            MissingResourceException => StatusCodes.Status404NotFound,
            InvalidWorkshopRequestException => StatusCodes.Status400BadRequest,
            PersistenceConflictException => StatusCodes.Status409Conflict,
            _ => 0
        };
        if (status == 0)
            return ValueTask.FromResult(false);

        http.Response.StatusCode = status;
        return problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            ProblemDetails = new ProblemDetails { Status = status, Detail = exception.Message }
        });
    }
}
