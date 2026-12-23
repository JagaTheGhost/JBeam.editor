import { useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import type { YouTubeVideo } from '../lib/youtube';

interface Props {
  video: YouTubeVideo;
  formattedDate: string;
}

export default function FeaturedVideoPlayer({ video, formattedDate }: Props) {
  const [playingInline, setPlayingInline] = useState(false);
  const [thumbSrc, setThumbSrc] = useState(video.thumbnailUrl);

  return (
    <article className="rounded-[6px] bg-[#181a1d] overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0">
      <div className="lg:col-span-7 bg-[#111317] relative aspect-video">
        {playingInline ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?rel=0`}
            title={video.title}
            className="w-full h-full border-0"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <div className="relative w-full h-full group">
            <img
              src={thumbSrc}
              alt={`${video.title} video thumbnail`}
              className="w-full h-full object-cover block"
              loading="eager"
              onError={() => {
                if (thumbSrc !== video.fallbackThumbnailUrl) {
                  setThumbSrc(video.fallbackThumbnailUrl);
                }
              }}
            />
            <button
              type="button"
              onClick={() => setPlayingInline(true)}
              className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover:bg-black/25 transition-colors cursor-pointer"
              aria-label={`Play ${video.title} inline`}
            >
              <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[4px] bg-[#2b6cb0] hover:bg-[#357ac4] text-white text-sm font-semibold shadow-lg transition-colors">
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Play Video</span>
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
        <div className="space-y-3">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#5b9bdf] block">
            Latest Upload
          </span>

          <h2 className="text-2xl sm:text-3xl font-bold text-[#e6ecf4] leading-tight">
            {video.title}
          </h2>

          <p className="font-mono text-xs text-[#8a97a8]">
            {formattedDate}
            {typeof video.viewCount === 'number'
              ? ` · ${video.viewCount.toLocaleString()} views`
              : ''}
          </p>
        </div>

        <div>
          <a
            href={video.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold rounded-[4px] bg-[#2b6cb0] hover:bg-[#357ac4] active:translate-y-[1px] text-white transition-all duration-150"
          >
            <span>Watch on YouTube</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}
