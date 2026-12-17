using Microsoft.EntityFrameworkCore;
using VoiceCast.Api.Models;

namespace VoiceCast.Api.Data;

public sealed class PostgresPodcastEpisodeStore(PodcastDbContext db) : IPodcastEpisodeStore
{
    public async Task<IReadOnlyList<PodcastEpisode>> GetRecentAsync(CancellationToken cancellationToken) =>
        await db.Episodes
            .AsNoTracking()
            .OrderByDescending(episode => episode.CreatedAt)
            .Take(30)
            .ToListAsync(cancellationToken);

    public async Task SaveAsync(PodcastEpisode episode, CancellationToken cancellationToken)
    {
        db.Episodes.Add(episode);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var episode = await db.Episodes.FindAsync([id], cancellationToken);
        if (episode is null)
        {
            return false;
        }

        db.Episodes.Remove(episode);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }
}
