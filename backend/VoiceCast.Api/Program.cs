using Microsoft.EntityFrameworkCore;
using VoiceCast.Api.Data;
using VoiceCast.Api.Models;
using VoiceCast.Api.Services;

var builder = WebApplication.CreateBuilder(args);

var allowedOrigins = builder.Configuration["Cors:AllowedOrigins"]?
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    ?? ["http://localhost:4301", "capacitor://localhost"];

var connectionString = builder.Configuration.GetConnectionString("VoiceCastDatabase");
if (string.IsNullOrWhiteSpace(connectionString))
{
    builder.Services.AddSingleton<IPodcastEpisodeStore, InMemoryPodcastEpisodeStore>();
}
else
{
    builder.Services.AddDbContext<PodcastDbContext>(options => options.UseNpgsql(connectionString));
    builder.Services.AddScoped<IPodcastEpisodeStore, PostgresPodcastEpisodeStore>();
}
builder.Services.AddHttpClient<PodcastAiService>();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(allowedOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()));

var app = builder.Build();

app.UseCors();
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapGet("/api/studio/status", (PodcastAiService ai) => Results.Ok(new
{
    demoMode = ai.IsDemoMode,
    persistentStorage = !string.IsNullOrWhiteSpace(connectionString),
    speechInput = "Browser speech recognition",
    speechPlayback = "Browser speech synthesis"
}));

app.MapPost("/api/studio/generate", async (
    GeneratePodcastRequest request,
    PodcastAiService ai,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.Idea) || request.Idea.Length > 4000)
    {
        return Results.BadRequest(new { error = "Share an idea between 1 and 4000 characters." });
    }

    if (request.DurationMinutes is < 1 or > 10)
    {
        return Results.BadRequest(new { error = "Choose an episode length between 1 and 10 minutes." });
    }

    if (string.IsNullOrWhiteSpace(request.Tone) || request.Tone.Length > 80)
    {
        return Results.BadRequest(new { error = "Choose a tone up to 80 characters long." });
    }
    if (request.SelectedTopic?.Length > 240)
    {
        return Results.BadRequest(new { error = "Choose a topic under 240 characters." });
    }

    try
    {
        return Results.Ok(await ai.GenerateAsync(request, cancellationToken));
    }
    catch (HttpRequestException exception)
    {
        return Results.Problem(exception.Message, statusCode: StatusCodes.Status502BadGateway);
    }
    catch (InvalidOperationException exception)
    {
        return Results.Problem(exception.Message, statusCode: StatusCodes.Status502BadGateway);
    }
});

app.MapPost("/api/studio/revise", async (
    RevisePodcastRequest request,
    PodcastAiService ai,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.Script)
        || request.Script.Length > 30000
        || string.IsNullOrWhiteSpace(request.Instruction)
        || request.Instruction.Length > 1000)
    {
        return Results.BadRequest(new { error = "Provide a script and an edit request of up to 1000 characters." });
    }

    try
    {
        return Results.Ok(await ai.ReviseAsync(request, cancellationToken));
    }
    catch (HttpRequestException exception)
    {
        return Results.Problem(exception.Message, statusCode: StatusCodes.Status502BadGateway);
    }
    catch (InvalidOperationException exception)
    {
        return Results.Problem(exception.Message, statusCode: StatusCodes.Status502BadGateway);
    }
});

app.MapGet("/api/episodes", async (IPodcastEpisodeStore store, CancellationToken cancellationToken) =>
    Results.Ok(await store.GetRecentAsync(cancellationToken)));

app.MapPost("/api/episodes", async (
    SaveEpisodeRequest request,
    IPodcastEpisodeStore store,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.Idea)
        || request.Idea.Length > 4000
        || string.IsNullOrWhiteSpace(request.Title)
        || request.Title.Length > 160
        || string.IsNullOrWhiteSpace(request.SelectedTopic)
        || request.SelectedTopic.Length > 240
        || string.IsNullOrWhiteSpace(request.Script)
        || request.Script.Length > 30000
        || string.IsNullOrWhiteSpace(request.Tone)
        || request.Tone.Length > 80
        || request.RelatedTopics is null
        || request.RelatedTopics.Length > 10
        || request.DurationMinutes is < 1 or > 10)
    {
        return Results.BadRequest(new { error = "The episode details are incomplete or exceed their size limits." });
    }

    var episode = new PodcastEpisode
    {
        Id = Guid.NewGuid(),
        Idea = request.Idea.Trim(),
        Title = request.Title.Trim(),
        SelectedTopic = request.SelectedTopic.Trim(),
        RelatedTopics = request.RelatedTopics,
        Script = request.Script.Trim(),
        Tone = request.Tone.Trim(),
        DurationMinutes = request.DurationMinutes,
        CreatedAt = DateTimeOffset.UtcNow
    };

    await store.SaveAsync(episode, cancellationToken);
    return Results.Created($"/api/episodes/{episode.Id}", episode);
});

app.MapDelete("/api/episodes/{id:guid}", async (
    Guid id,
    IPodcastEpisodeStore store,
    CancellationToken cancellationToken) =>
{
    if (!await store.DeleteAsync(id, cancellationToken))
    {
        return Results.NotFound();
    }

    return Results.NoContent();
});

if (!string.IsNullOrWhiteSpace(connectionString))
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<PodcastDbContext>();
    await db.Database.EnsureCreatedAsync();
}

app.Run();
