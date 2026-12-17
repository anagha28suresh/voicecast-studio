using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VoiceCast.Api.Models;

namespace VoiceCast.Api.Services;

public sealed class PodcastAiService(HttpClient httpClient, IConfiguration configuration)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly string? _apiKey = configuration["AI:ApiKey"];
    private readonly string _baseUrl = configuration["AI:BaseUrl"] ?? "https://api.openai.com/v1";
    private readonly string _model = configuration["AI:Model"] ?? "gpt-4o-mini";

    public bool IsDemoMode => string.IsNullOrWhiteSpace(_apiKey);

    public async Task<PodcastDraft> GenerateAsync(GeneratePodcastRequest request, CancellationToken cancellationToken)
    {
        if (IsDemoMode)
        {
            return CreateDemoDraft(request);
        }

        var userPrompt = $"""
            Create a short, listenable podcast episode from this spoken idea.
            Return only a JSON object with exactly these string/array fields:
            title, selectedTopic, relatedTopics (array of 3 short strings), script.
            Stay grounded in the speaker's idea. Do not invent personal experiences, facts, studies, or quotes.
            The related topics should be useful adjacent angles, not claimed research.
            Keep the script suitable for about {request.DurationMinutes} minute(s), with a natural {request.Tone} tone.
            {TopicInstruction(request.SelectedTopic)}

            Spoken idea:
            {request.Idea}
            """;

        var content = await CompleteAsync(
            "You are a careful podcast producer. Write engaging, natural spoken scripts and never present invented facts as verified.",
            userPrompt,
            jsonObject: true,
            cancellationToken);

        var draft = Deserialize<PodcastDraft>(content);
        if (string.IsNullOrWhiteSpace(draft.Title)
            || string.IsNullOrWhiteSpace(draft.SelectedTopic)
            || string.IsNullOrWhiteSpace(draft.Script)
            || draft.RelatedTopics is null)
        {
            throw new InvalidOperationException("The AI provider returned an incomplete podcast draft.");
        }

        return draft with { DemoMode = false };
    }

    public async Task<RevisePodcastResponse> ReviseAsync(RevisePodcastRequest request, CancellationToken cancellationToken)
    {
        if (IsDemoMode)
        {
            return new RevisePodcastResponse(ReviseDemoScript(request.Script, request.Instruction), DemoMode: true);
        }

        var revisedScript = await CompleteAsync(
            "You are a careful podcast script editor. Preserve the author's meaning and do not invent facts or personal stories.",
            $"""
            Revise the podcast script according to the user's instruction. Return only the revised script text.

            User instruction:
            {request.Instruction}

            Current script:
            {request.Script}
            """,
            jsonObject: false,
            cancellationToken);

        if (string.IsNullOrWhiteSpace(revisedScript))
        {
            throw new InvalidOperationException("The AI provider returned an empty revised script.");
        }

        return new RevisePodcastResponse(revisedScript.Trim(), DemoMode: false);
    }

    private async Task<string> CompleteAsync(
        string systemPrompt,
        string userPrompt,
        bool jsonObject,
        CancellationToken cancellationToken)
    {
        var requestPayload = new Dictionary<string, object?>
        {
            ["model"] = _model,
            ["temperature"] = 0.65,
            ["messages"] = new[]
            {
                new { role = "system", content = systemPrompt },
                new { role = "user", content = userPrompt }
            }
        };
        if (jsonObject)
        {
            requestPayload["response_format"] = new { type = "json_object" };
        }

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"{_baseUrl.TrimEnd('/')}/chat/completions");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
        request.Content = JsonContent.Create(requestPayload);

        using var response = await httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException(
                $"The configured AI provider returned HTTP {(int)response.StatusCode}.",
                inner: null,
                response.StatusCode);
        }

        using var responsePayload = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken),
            cancellationToken: cancellationToken);
        if (!responsePayload.RootElement.TryGetProperty("choices", out var choices)
            || choices.GetArrayLength() == 0
            || !choices[0].TryGetProperty("message", out var message)
            || !message.TryGetProperty("content", out var content)
            || content.ValueKind != JsonValueKind.String)
        {
            throw new InvalidOperationException("The AI provider returned an unsupported response.");
        }

        return content.GetString()?.Trim() ?? string.Empty;
    }

    private static T Deserialize<T>(string content)
    {
        var json = content.Trim();
        if (json.StartsWith("```", StringComparison.Ordinal))
        {
            json = json
                .Replace("```json", string.Empty, StringComparison.OrdinalIgnoreCase)
                .Replace("```", string.Empty, StringComparison.Ordinal)
                .Trim();
        }

        return JsonSerializer.Deserialize<T>(json, JsonOptions)
            ?? throw new InvalidOperationException("The AI provider returned invalid JSON.");
    }

    private static PodcastDraft CreateDemoDraft(GeneratePodcastRequest request)
    {
        var topic = string.IsNullOrWhiteSpace(request.SelectedTopic)
            ? FirstSentence(request.Idea)
            : request.SelectedTopic.Trim();
        if (topic.Length > 90)
        {
            topic = topic[..90].TrimEnd();
        }

        var relatedTopics = new[]
        {
            $"A personal perspective on {topic}",
            $"Small changes connected to {topic}",
            $"Questions worth exploring about {topic}"
        };
        var title = $"A fresh take on {topic}";
        var script = $"""
            [Opening]
            Welcome to VoiceCast. Today, we're exploring {topic}.

            [The idea]
            This episode starts with something you brought into the conversation: {request.Idea.Trim()}
            Rather than treating one experience as a universal answer, let's stay curious about what it can mean to different people.

            [A few angles]
            One angle is the personal perspective: what does this topic look like in an ordinary day?
            Another is the small changes connected to it. Tiny experiments can be easier to reflect on than sweeping promises.
            And there are questions worth exploring: what feels helpful, what might be different for someone else, and what would you like to learn next?

            [Closing]
            Keep the part that resonates and leave the rest. Thanks for listening to VoiceCast. We'll pick up another idea next time.
            """;

        return new PodcastDraft(title, topic, relatedTopics, script, DemoMode: true);
    }

    private static string ReviseDemoScript(string script, string instruction)
    {
        if (instruction.Contains("short", StringComparison.OrdinalIgnoreCase)
            || instruction.Contains("brief", StringComparison.OrdinalIgnoreCase))
        {
            var words = script.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            return string.Join(' ', words.Take(Math.Max(35, words.Length * 2 / 3)));
        }

        if (instruction.Contains("intro", StringComparison.OrdinalIgnoreCase)
            || instruction.Contains("opening", StringComparison.OrdinalIgnoreCase))
        {
            return $"[New opening]\nLet's begin with a question: what does this idea look like in your everyday life?\n\n{script}";
        }

        return $"{script.Trim()}\n\n[Demo edit]\nRequested change: {instruction.Trim()}\nConnect an AI provider to apply natural-language edits to the script.";
    }

    private static string FirstSentence(string text)
    {
        var trimmed = text.Trim();
        var periodIndex = trimmed.IndexOfAny(['.', '!', '?']);
        return periodIndex is > 0 and < 100
            ? trimmed[..periodIndex]
            : trimmed.Length <= 90 ? trimmed : trimmed[..90];
    }

    private static string TopicInstruction(string? selectedTopic) =>
        string.IsNullOrWhiteSpace(selectedTopic)
            ? "Choose a concise central topic from the spoken idea."
            : $"The user chose this angle: {selectedTopic.Trim()}";
}
