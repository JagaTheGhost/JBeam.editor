import { useEffect, useState } from 'react';
import { GitFork, Star, ExternalLink } from 'lucide-react';
import { STORE_METRICS } from '../config/metrics';
import { EXTERNAL_LINKS } from '../config/site';
import { fetchGitHubRepoStats, type GitHubRepoStats } from '../config/github';

type Status = 'loading' | 'ready' | 'unavailable';

export default function GitHubStats() {
  const [status, setStatus] = useState<Status>('loading');
  const [stats, setStats] = useState<GitHubRepoStats | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchGitHubRepoStats().then((data) => {
      if (!mounted) return;
      if (data) {
        setStats(data);
        setStatus('ready');
      } else {
        setStatus('unavailable');
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const hasStoreMetrics =
    STORE_METRICS.acquisitions !== null ||
    STORE_METRICS.rating !== null ||
    STORE_METRICS.reviewCount !== null;

  return (
    <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
      <a
        href={EXTERNAL_LINKS.github}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-3 px-3 py-1.5 rounded-[4px] bg-[#1e2126] hover:bg-[#24282f] text-[#dce3ec] transition-colors"
        aria-label="JBeam.editor GitHub repository statistics"
      >
        {status === 'ready' && stats ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-[#d6a44c]" aria-hidden="true" />
              <span>{stats.stars.toLocaleString()}</span>
              <span className="text-[#8a97a8]">stars</span>
            </span>
            <span className="text-white/15" aria-hidden="true">|</span>
            <span className="inline-flex items-center gap-1.5">
              <GitFork className="w-3.5 h-3.5 text-[#5b9bdf]" aria-hidden="true" />
              <span>{stats.forks.toLocaleString()}</span>
              <span className="text-[#8a97a8]">forks</span>
            </span>
          </>
        ) : status === 'loading' ? (
          <span className="text-[#8a97a8]">GitHub Repository · Loading stats…</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[#dce3ec]">
            <span>JagaTheGhost/JBeam.editor</span>
            <ExternalLink className="w-3 h-3 text-[#8a97a8]" aria-hidden="true" />
          </span>
        )}
      </a>

      {hasStoreMetrics && (
        <div
          className="inline-flex items-center gap-3 px-3 py-1.5 rounded-[4px] bg-[#181a1d] text-[#dce3ec]"
          title={
            STORE_METRICS.lastUpdated
              ? `Microsoft Store Partner Center metrics (updated ${STORE_METRICS.lastUpdated})`
              : 'Microsoft Store Partner Center metrics'
          }
        >
          {STORE_METRICS.acquisitions !== null && (
            <span>{STORE_METRICS.acquisitions.toLocaleString()} Store acquisitions</span>
          )}
          {STORE_METRICS.rating !== null && (
            <span>{STORE_METRICS.rating.toFixed(1)} ★ Store rating</span>
          )}
          {STORE_METRICS.reviewCount !== null && (
            <span>{STORE_METRICS.reviewCount.toLocaleString()} written reviews</span>
          )}
        </div>
      )}
    </div>
  );
}
