using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Workshop.Business;
using Workshop.Business.Abstractions;
using Workshop.Data;
using Workshop.Data.Repositories;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("Workshop")
    ?? throw new InvalidOperationException("Configure the ConnectionStrings:Workshop value.");
var seedDemoData = builder.Configuration.GetValue("Workshop:SeedDemoData", true);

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
builder.Services.AddScoped<IWorkshopUnitOfWork, WorkshopUnitOfWork>();
builder.Services.AddScoped<CustomerService>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<ProjectService>();
builder.Services.AddScoped<DemoDataSeeder>();
builder.Services.AddSingleton<PricingService>();
builder.Services.AddControllers();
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
}

app.UseExceptionHandler();
app.UseStaticFiles();
app.UseSwagger();
app.UseSwaggerUI(options =>
{
    options.SwaggerEndpoint("./v1/swagger.json", "Workshop Pricing API v1");
    options.InjectJavascript("../swagger-list.js");
    options.InjectStylesheet("../swagger-list.css");
});
app.MapControllers();
app.MapFallback("/api/{**path}", ApiRouteNotFound).ExcludeFromDescription();

var frontendRoot = Path.GetFullPath(Path.Combine(
    app.Environment.ContentRootPath, "..", "..", "frontend", "dist", "workshop", "browser"));
if (File.Exists(Path.Combine(frontendRoot, "index.html")))
{
    var frontendFiles = new PhysicalFileProvider(frontendRoot);
    app.Lifetime.ApplicationStopped.Register(frontendFiles.Dispose);
    var frontend = new StaticFileOptions { FileProvider = frontendFiles };
    app.UseStaticFiles(frontend);

    // Angular handles deep links. Requests to reserved server paths still return a real HTTP 404.
    app.MapFallbackToFile("index.html", frontend);
    app.MapFallback("/swagger/{**path}", () => Results.NotFound()).ExcludeFromDescription();
}
else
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

static IResult ApiRouteNotFound() => Results.Problem(
    statusCode: StatusCodes.Status404NotFound,
    title: "مسار خدمة الورشة غير متاح");
