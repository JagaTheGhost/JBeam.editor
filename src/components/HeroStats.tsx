import { useEffect, useRef, useState } from 'react';
import { Download, Star, GitFork, ArrowUpRight } from 'lucide-react';
import { PROJECT_METRICS } from '../config/metrics';
import { EXTERNAL_LINKS } from '../config/site';
import { fetchGitHubRepoStats } from '../config/github';

function parseMetricDisplay(raw: string): { target: number | null; suffix: string } {
  const match = raw.trim().match(/^(\d+)(.*)$/);
  if (!match) return { target: null, suffix: '' };
  return { target: Number.parseInt(match[1], 10), suffix: match[2] ?? '' };
}

function animateCount(
  target: number,
  onUpdate: (value: number) => void,
  onComplete: () => void,
  durationMs = 1050
): () => void {
  if (
    typeof window === 'undefined' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    onUpdate(target);
    onComplete();
    return () => {};
  }

  let frameId = 0;
  const start = performance.now();

  const step = (now: number) => {
    const progress = Math.min((now - start) / durationMs, 1);
    // Exponential ease-out for a crisp telemetry settle
    const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
    onUpdate(Math.round(target * eased));
    if (progress < 1) {
      frameId = window.requestAnimationFrame(step);
    } else {
      onComplete();
    }
  };

  frameId = window.requestAnimationFrame(step);
  return () => window.cancelAnimationFrame(frameId);
}

interface HeroStatsProps {
  mode?: 'hero' | 'community';
}

export default function HeroStats({ mode = 'hero' }: HeroStatsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const parsedDownloads = parseMetricDisplay(PROJECT_METRICS.monthlyDownloads);

  const [inView, setInView] = useState(false);
  const [downloadCount, setDownloadCount] = useState<number | null>(parsedDownloads.target);
  const [downloadSettled, setDownloadSettled] = useState(false);
  const [starStatus, setStarStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [starTarget, setStarTarget] = useState<number | null>(null);
  const [starDisplay, setStarDisplay] = useState<number | null>(null);
  const [starSettled, setStarSettled] = useState(false);
  const [forkTarget, setForkTarget] = useState<number | null>(null);
  const [forkDisplay, setForkDisplay] = useState<number | null>(null);
  const [forkSettled, setForkSettled] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchGitHubRepoStats().then((data) => {
      if (!mounted) return;
      if (data) {
        setStarTarget(data.stars);
        setStarDisplay(data.stars);
        setForkTarget(data.forks);
        setForkDisplay(data.forks);
        setStarStatus('ready');
      } else {
        setStarStatus('unavailable');
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!inView || parsedDownloads.target === null) return;
    setDownloadSettled(false);
    return animateCount(
      parsedDownloads.target,
      setDownloadCount,
      () => setDownloadSettled(true),
      1050
    );
  }, [inView, parsedDownloads.target]);

  useEffect(() => {
    if (!inView || starTarget === null) return;
    setStarSettled(false);
    return animateCount(
      starTarget,
      setStarDisplay,
      () => setStarSettled(true),
      950
    );
  }, [inView, starTarget]);

  useEffect(() => {
    if (!inView || forkTarget === null) return;
    setForkSettled(false);
    return animateCount(
      forkTarget,
      setForkDisplay,
      () => setForkSettled(true),
      1050
    );
  }, [inView, forkTarget]);

  const downloadsText =
    parsedDownloads.target !== null && downloadCount !== null
      ? `${downloadCount.toLocaleString()}${parsedDownloads.suffix}`
      : PROJECT_METRICS.monthlyDownloads;

  return (
    <div
      ref={containerRef}
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-8 w-full lg:max-w-[260px] lg:ml-auto"
      aria-label="Project statistics"
    >
      {mode === 'hero' ? (
        <div
          data-reveal
          className="group relative pl-5 py-1 transition-transform duration-200 hover:translate-x-1"
        >
          <span
            aria-hidden="true"
            className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#5b9bdf]/45 group-hover:bg-[#5b9bdf] transition-colors duration-200"
          />
          <div className="flex items-center gap-2 text-[#8a97a8]">
            <Download className="w-3.5 h-3.5 text-[#5b9bdf]" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em]">
              Downloads
            </span>
          </div>
          <p
            className={`mt-1.5 font-['Rajdhani'] text-5xl sm:text-6xl font-bold leading-none tracking-tight tabular-nums transition-colors duration-500 ${
              downloadSettled ? 'text-[#e6ecf4]' : 'text-[#5b9bdf]'
            }`}
          >
            {downloadsText}
          </p>
          <p className="mt-1.5 font-mono text-xs text-[#929eae]">
            {PROJECT_METRICS.monthlyDownloadsLabel}
          </p>
        </div>
      ) : (
        <a
          href={`${EXTERNAL_LINKS.github}/forks`}
          target="_blank"
          rel="noopener noreferrer"
          data-reveal
          className="group relative pl-5 py-1 block transition-transform duration-200 hover:translate-x-1"
          aria-label="View JBeam.editor GitHub repository forks"
        >
          <span
            aria-hidden="true"
            className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#5b9bdf]/45 group-hover:bg-[#5b9bdf] transition-colors duration-200"
          />
          <div className="flex items-center gap-2 text-[#8a97a8]">
            <GitFork className="w-3.5 h-3.5 text-[#5b9bdf]" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em]">
              GitHub Forks
            </span>
            <ArrowUpRight
              className="w-3.5 h-3.5 text-[#7b8798] group-hover:text-[#5b9bdf] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150"
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-1.5 font-['Rajdhani'] text-5xl sm:text-6xl font-bold leading-none tracking-tight tabular-nums transition-colors duration-500 ${
              starStatus === 'ready' && forkSettled ? 'text-[#e6ecf4]' : 'text-[#5b9bdf]'
            }`}
          >
            {starStatus === 'ready' && forkDisplay !== null
              ? forkDisplay.toLocaleString()
              : starStatus === 'loading'
                ? '…'
                : 'GitHub'}
          </p>
          <p className="mt-1.5 font-mono text-xs text-[#929eae] group-hover:text-[#dce3ec] transition-colors">
            {starStatus === 'unavailable'
              ? 'Community forks'
              : 'Active repository forks'}
          </p>
        </a>
      )}

      {/* Live GitHub Stars */}
      <a
        href={EXTERNAL_LINKS.github}
        target="_blank"
        rel="noopener noreferrer"
        data-reveal
        style={{ transitionDelay: '120ms' }}
        className="group relative pl-5 py-1 block transition-transform duration-200 hover:translate-x-1"
        aria-label="View JBeam.editor GitHub repository and stars"
      >
        <span
          aria-hidden="true"
          className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#5b9bdf]/45 group-hover:bg-[#5b9bdf] transition-colors duration-200"
        />
        <div className="flex items-center gap-2 text-[#8a97a8]">
          <Star className="w-3.5 h-3.5 text-[#d6a44c]" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-[0.14em]">
            GitHub Stars
          </span>
          <ArrowUpRight
            className="w-3.5 h-3.5 text-[#7b8798] group-hover:text-[#5b9bdf] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150"
            aria-hidden="true"
          />
        </div>
        <p
          className={`mt-1.5 font-['Rajdhani'] text-5xl sm:text-6xl font-bold leading-none tracking-tight tabular-nums transition-colors duration-500 ${
            starStatus === 'ready' && starSettled ? 'text-[#e6ecf4]' : 'text-[#5b9bdf]'
          }`}
        >
          {starStatus === 'ready' && starDisplay !== null
            ? starDisplay.toLocaleString()
            : starStatus === 'loading'
              ? '…'
              : 'GitHub'}
        </p>
        <p className="mt-1.5 font-mono text-xs text-[#929eae] group-hover:text-[#dce3ec] transition-colors">
          {starStatus === 'unavailable'
            ? 'Open-source repository'
            : 'JagaTheGhost/JBeam.editor'}
        </p>
      </a>
    </div>
  );
}
