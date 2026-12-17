using VoiceCast.Api.Models;

namespace VoiceCast.Api.Data;

public interface IPodcastEpisodeStore
{
    Task<IReadOnlyList<PodcastEpisode>> GetRecentAsync(CancellationToken cancellationToken);
    Task SaveAsync(PodcastEpisode episode, CancellationToken cancellationToken);
    Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken);
}
