namespace VoiceCast.Api.Models;

public sealed class PodcastEpisode
{
    public Guid Id { get; set; }
    public required string Idea { get; set; }
    public required string Title { get; set; }
    public required string SelectedTopic { get; set; }
    public required string[] RelatedTopics { get; set; }
    public required string Script { get; set; }
    public required string Tone { get; set; }
    public int DurationMinutes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
