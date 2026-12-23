import { useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import type { YouTubeVideo } from '../lib/youtube';

interface VideoWithDate extends YouTubeVideo {
  formattedDate: string;
}

interface Props {
  videos: VideoWithDate[];
  channelUrl: string;
  feedSource: 'live' | 'cache' | 'unavailable';
}

export default function VideosExplorer({ videos, channelUrl, feedSource }: Props) {
  const [activeEmbedVideo, setActiveEmbedVideo] = useState<VideoWithDate | null>(null);
  const [fallbackThumbs, setFallbackThumbs] = useState<Record<string, boolean>>({});

  if (videos.length === 0 || feedSource === 'unavailable') {
    return (
      <div className="rounded-[6px] bg-[#181a1d] p-8 sm:p-10 text-center space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold text-[#e6ecf4]">
          Unable to load recent channel uploads right now
        </h2>
        <p className="text-sm text-[#929eae] max-w-lg mx-auto">
          The public YouTube feed did not return entries during this build. Browse all videos and
          livestreams directly on YouTube.
        </p>
        <div>
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-[4px] bg-[#2b6cb0] hover:bg-[#357ac4] text-white transition-colors"
          >
            <span>Open YouTube Channel</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-[#e6ecf4]">Top Videos</h2>

      {/* Inline Privacy-Conscious Player (on explicit Play click) */}
      {activeEmbedVideo && (
        <div className="rounded-[6px] bg-[#181a1d] overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 py-3 bg-[#141619]">
            <p className="text-sm font-medium text-[#e6ecf4] truncate">
              {activeEmbedVideo.title}
            </p>
            <button
              type="button"
              onClick={() => setActiveEmbedVideo(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] bg-[#1e2126] hover:bg-[#2b3038] text-xs font-mono text-[#a4b0c0] hover:text-[#e6ecf4] cursor-pointer shrink-0"
              aria-label="Close embedded video player"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
          <div className="aspect-video bg-[#111317]">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${activeEmbedVideo.id}?rel=0`}
              title={activeEmbedVideo.title}
              className="w-full h-full border-0"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        </div>
      )}

      {/* Top Videos Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {videos.map((video) => {
          const thumb = fallbackThumbs[video.id]
            ? video.fallbackThumbnailUrl
            : video.thumbnailUrl;

          return (
            <article
              key={video.id}
              className="jb-card overflow-hidden flex flex-col justify-between"
            >
              <div>
                <button
                  type="button"
                  onClick={() => setActiveEmbedVideo(video)}
                  className="block w-full relative aspect-video bg-[#111317] group overflow-hidden cursor-pointer"
                  aria-label={`Play ${video.title} inline`}
                >
                  <img
                    src={thumb}
                    alt={`${video.title} thumbnail`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    onError={() => {
                      if (!fallbackThumbs[video.id]) {
                        setFallbackThumbs((prev) => ({ ...prev, [video.id]: true }));
                      }
                    }}
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#2b6cb0] text-white shadow-md">
                      <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </span>
                </button>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#8a97a8]">
                    <time dateTime={video.publishedAt}>{video.formattedDate}</time>
                    {typeof video.viewCount === 'number' && (
                      <span className="text-[#5b9bdf]">
                        {video.viewCount.toLocaleString()} views
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-semibold text-[#e6ecf4] leading-snug line-clamp-2">
                    <a
                      href={video.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 hover:text-[#5b9bdf] transition-colors"
                    >
                      <span>{video.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-1 opacity-60" aria-hidden="true" />
                    </a>
                  </h3>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
