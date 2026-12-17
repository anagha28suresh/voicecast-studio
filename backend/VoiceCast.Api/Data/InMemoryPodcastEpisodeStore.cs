using System.Collections.Concurrent;
using VoiceCast.Api.Models;

namespace VoiceCast.Api.Data;

public sealed class InMemoryPodcastEpisodeStore : IPodcastEpisodeStore
{
    private readonly ConcurrentDictionary<Guid, PodcastEpisode> _episodes = new();

    public Task<IReadOnlyList<PodcastEpisode>> GetRecentAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        IReadOnlyList<PodcastEpisode> episodes = _episodes.Values
            .OrderByDescending(episode => episode.CreatedAt)
            .Take(30)
            .ToArray();
        return Task.FromResult(episodes);
    }

    public Task SaveAsync(PodcastEpisode episode, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        _episodes[episode.Id] = episode;
        return Task.CompletedTask;
    }

    public Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(_episodes.TryRemove(id, out _));
    }
}
