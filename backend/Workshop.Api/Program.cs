using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Workshop.Api.Authentication;
using Workshop.Api.Controllers;
using Workshop.Business;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;
using Workshop.Data;
using Workshop.Data.Repositories;

var createOwner = args is ["create-owner"];
var builder = WebApplication.CreateBuilder(createOwner ? [] : args);
var connection = builder.Configuration.GetConnectionString("Workshop")
    ?? throw new InvalidOperationException("Configure the ConnectionStrings:Workshop value.");
var seedDemoData = !createOwner && builder.Configuration.GetValue("Workshop:SeedDemoData", false);

builder.Services.AddDbContext<WorkshopDbContext>((services, options) =>
{
    options.UseNpgsql(connection);
    if (seedDemoData)
    {
        // EF tooling uses the synchronous callback. Host startup uses the asynchronous callback.
        options.UseSeeding((db, _) => SeedWorkshopAsync(db, services, default).GetAwaiter().GetResult());
        options.UseAsyncSeeding((db, _, ct) => SeedWorkshopAsync(db, services, ct));
    }
});
builder.Services.AddScoped<ICustomerRepository, CustomerRepository>();
builder.Services.AddScoped<IMaterialRepository, MaterialRepository>();
builder.Services.AddScoped<IProjectRepository, ProjectRepository>();
builder.Services.AddScoped<IDrawingDraftRepository, DrawingDraftRepository>();
builder.Services.AddScoped<DrawingDraftService>();
builder.Services.AddScoped<IDrawingTemplateRepository, DrawingTemplateRepository>();
builder.Services.AddScoped<DrawingTemplateService>();
builder.Services.AddScoped<IProfileCatalogRepository, ProfileCatalogRepository>();
builder.Services.AddScoped<ProfileCatalogService>();
builder.Services.AddScoped<IWorkshopUnitOfWork, WorkshopUnitOfWork>();
builder.Services.AddScoped<CustomerService>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<ProjectService>();
builder.Services.AddScoped<DemoDataSeeder>();
builder.Services.AddSingleton<PricingService>();
builder.Services.AddScoped<IWorkshopUserRepository, WorkshopUserRepository>();
builder.Services.AddScoped<IPasswordHasher<WorkshopUser>, PasswordHasher<WorkshopUser>>();
builder.Services.Configure<PasswordHasherOptions>(options => options.IterationCount = 220_000);
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "__Host-Workshop.Auth";
    options.Cookie.Path = "/";
    options.Cookie.HttpOnly = true;
    options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
    options.Events.OnRedirectToLogin = context =>
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToAccessDenied = context =>
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorization();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-XSRF-TOKEN";
    options.Cookie.Name = "__Host-Workshop.Antiforgery";
    options.Cookie.Path = "/";
    options.Cookie.HttpOnly = true;
    options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    options.Cookie.SameSite = SameSiteMode.Strict;
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(AuthController.LoginRateLimit, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));
});
builder.Services.AddControllersWithViews(options =>
{
    options.Filters.Add(new AutoValidateAntiforgeryTokenAttribute());
    options.Filters.Add(new ResponseCacheAttribute { NoStore = true, Location = ResponseCacheLocation.None });
}).ConfigureApiBehaviorOptions(options =>
{
    options.InvalidModelStateResponseFactory = CreateValidationResponse;
    options.ClientErrorMapping[StatusCodes.Status400BadRequest].Title = "تعذّر التحقق من الطلب. حدّث الصفحة وحاول مجدداً.";
});
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<Workshop.Api.WorkshopExceptionHandler>();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new() { Title = "Workshop Pricing API", Version = "v1" });
    Workshop.Api.OpenApi.DtoSchemaIds.Configure(options);
    foreach (var name in new[] { "Workshop.Api", "Workshop.Business", "Workshop.Data" })
        options.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, $"{name}.xml"), includeControllerXmlComments: true);
});

var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<WorkshopDbContext>();
    await db.Database.MigrateAsync();
    if (createOwner)
    {
        Environment.ExitCode = await CreateOwnerCommand.RunAsync(scope.ServiceProvider);
        return;
    }
}

var serveBuiltFrontend = app.Configuration.GetValue("Workshop:ServeBuiltFrontend", true);
var frontendRoot = Path.GetFullPath(Path.Combine(
    app.Environment.ContentRootPath, "..", "..", "frontend", "dist", "workshop", "browser"));
var frontendIndex = Path.Combine(frontendRoot, "index.html");
var frontendBuilt = serveBuiltFrontend && File.Exists(frontendIndex);

app.UseExceptionHandler();
app.UseStatusCodePages(context => WriteEmptyResponseAsync(context, frontendBuilt ? frontendIndex : null));
app.UseStaticFiles();
app.UseSwagger();
app.UseSwaggerUI(options =>
{
    options.SwaggerEndpoint("./v1/swagger.json", "Workshop Pricing API v1");
    options.InjectJavascript("../swagger-list.js");
    options.InjectStylesheet("../swagger-list.css");
});
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers().RequireAuthorization();

if (frontendBuilt)
{
    var frontendFiles = new PhysicalFileProvider(frontendRoot);
    app.Lifetime.ApplicationStopped.Register(frontendFiles.Dispose);
    var frontend = new StaticFileOptions { FileProvider = frontendFiles };
    app.UseStaticFiles(frontend);
}
else if (serveBuiltFrontend)
{
    app.MapGet("/", () => Results.Problem(
        statusCode: StatusCodes.Status503ServiceUnavailable,
        title: "واجهة الورشة غير مبنية",
        detail: "نفّذ npm ci ثم npm run build من مجلد frontend، وأعد تشغيل خادم الورشة."))
        .ExcludeFromDescription();
}

await app.RunAsync();

static async Task SeedWorkshopAsync(DbContext db, IServiceProvider services, CancellationToken ct)
{
    // A CLI downgrade to migration 0 removes the tables the seeder reads.
    if ((await db.Database.GetAppliedMigrationsAsync(ct)).Any())
        await services.GetRequiredService<DemoDataSeeder>().SeedAsync(ct);
}

static IActionResult CreateValidationResponse(ActionContext context)
{
    var factory = context.HttpContext.RequestServices.GetRequiredService<ProblemDetailsFactory>();
    var problem = factory.CreateValidationProblemDetails(context.HttpContext, context.ModelState,
        title: "بيانات الطلب غير صالحة.");

    foreach (var field in problem.Errors.Keys.ToArray())
        problem.Errors[field] = [ValidationMessage(field)];

    var primaryField = problem.Errors.Keys.FirstOrDefault(field => field.StartsWith('$'));
    if (primaryField is null && problem.Errors.Count == 1)
        primaryField = problem.Errors.Keys.Single();

    problem.Detail = primaryField is null ? "راجع الحقول المطلوبة والقيم المدخلة." : ValidationMessage(primaryField);

    return new JsonResult(problem)
    {
        StatusCode = StatusCodes.Status400BadRequest,
        ContentType = "application/problem+json"
    };
}

static string ValidationMessage(string field)
{
    var fieldName = field[(field.LastIndexOf('.') + 1)..].ToLowerInvariant();
    return fieldName switch
    {
        "" or "$" or "request" => "تعذّرت قراءة بيانات الطلب. تحقّق من البيانات المرسلة.",
        "name" => "أدخل اسماً صالحاً.",
        "username" => "أدخل اسم المستخدم.",
        "password" => "أدخل كلمة مرور صالحة.",
        "title" => "أدخل عنواناً صالحاً للمشروع.",
        "itemname" => "أدخل اسماً صالحاً للقطعة.",
        "widthcm" => "أدخل العرض بالسنتيمتر كرقم صالح.",
        "heightcm" => "أدخل الارتفاع بالسنتيمتر كرقم صالح.",
        "quantity" => "أدخل عدداً صالحاً للقطع.",
        "amount" => "أدخل مبلغاً صالحاً للدفعة.",
        "paymentdate" => "أدخل تاريخاً صالحاً للدفعة.",
        "customerid" => "اختر زبوناً صالحاً.",
        "materialid" => "اختر مادة صالحة.",
        _ => "أدخل قيمة صالحة لهذا الحقل."
    };
}

static Task WriteEmptyResponseAsync(StatusCodeContext statusContext, string? frontendIndex)
{
    var http = statusContext.HttpContext;
    var path = http.Request.Path;
    var status = http.Response.StatusCode;

    if (path.StartsWithSegments("/api"))
    {
        var title = status switch
        {
            StatusCodes.Status401Unauthorized => "سجّل الدخول للمتابعة.",
            StatusCodes.Status403Forbidden => "هذا الإجراء غير متاح لحسابك.",
            StatusCodes.Status429TooManyRequests => "محاولات دخول كثيرة. انتظر دقيقة وحاول مجدداً.",
            StatusCodes.Status404NotFound => "مسار خدمة الورشة غير متاح",
            StatusCodes.Status405MethodNotAllowed => "طريقة الطلب غير مدعومة",
            _ => null
        };
        if (title is null)
            return Task.CompletedTask;

        var factory = http.RequestServices.GetRequiredService<ProblemDetailsFactory>();
        var detail = status == StatusCodes.Status405MethodNotAllowed
            ? "استخدم إحدى طرق الطلب المسموحة لهذا المسار."
            : null;
        var type = status == StatusCodes.Status429TooManyRequests
            ? "https://www.rfc-editor.org/rfc/rfc6585#section-4"
            : null;
        var problem = factory.CreateProblemDetails(http, status, title, type: type, detail: detail);
        return Results.Problem(problem).ExecuteAsync(http);
    }

    // Serve Angular only after server routing has left a browser navigation unmatched.
    var browserNavigation = HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method);
    if (status == StatusCodes.Status404NotFound && frontendIndex is not null && browserNavigation &&
        http.GetEndpoint() is null && !path.StartsWithSegments("/swagger") && !Path.HasExtension(path.Value?.TrimEnd('/')))
    {
        http.Response.StatusCode = StatusCodes.Status200OK;
        return Results.File(frontendIndex, "text/html; charset=utf-8").ExecuteAsync(http);
    }

    return Task.CompletedTask;
}
