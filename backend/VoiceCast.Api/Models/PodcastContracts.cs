namespace VoiceCast.Api.Models;

public sealed record GeneratePodcastRequest(
    string Idea,
    string? SelectedTopic,
    string Tone,
    int DurationMinutes);

public sealed record RevisePodcastRequest(string Script, string Instruction);

public sealed record PodcastDraft(
    string Title,
    string SelectedTopic,
    string[] RelatedTopics,
    string Script,
    bool DemoMode);

public sealed record SaveEpisodeRequest(
    string Idea,
    string Title,
    string SelectedTopic,
    string[] RelatedTopics,
    string Script,
    string Tone,
    int DurationMinutes);

public sealed record RevisePodcastResponse(string Script, bool DemoMode);
