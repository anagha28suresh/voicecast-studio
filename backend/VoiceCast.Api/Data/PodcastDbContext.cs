using Microsoft.EntityFrameworkCore;
using VoiceCast.Api.Models;

namespace VoiceCast.Api.Data;

public sealed class PodcastDbContext(DbContextOptions<PodcastDbContext> options) : DbContext(options)
{
    public DbSet<PodcastEpisode> Episodes => Set<PodcastEpisode>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PodcastEpisode>(entity =>
        {
            entity.HasKey(episode => episode.Id);
            entity.Property(episode => episode.Idea).HasMaxLength(4000).IsRequired();
            entity.Property(episode => episode.Title).HasMaxLength(160).IsRequired();
            entity.Property(episode => episode.SelectedTopic).HasMaxLength(240).IsRequired();
            entity.Property(episode => episode.RelatedTopics).HasColumnType("text[]").IsRequired();
            entity.Property(episode => episode.Script).HasMaxLength(30000).IsRequired();
            entity.Property(episode => episode.Tone).HasMaxLength(80).IsRequired();
            entity.Property(episode => episode.DurationMinutes).IsRequired();
            entity.Property(episode => episode.CreatedAt).IsRequired();
            entity.HasIndex(episode => episode.CreatedAt);
        });
    }
}
