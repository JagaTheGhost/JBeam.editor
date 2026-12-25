import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, FileText, ArrowRight } from 'lucide-react';
import { withBase } from '../config/paths';

interface SearchEntry {
  slug: string;
  title: string;
  description: string;
  group: string;
  headings: string[];
  content: string;
}

interface SearchResult extends SearchEntry {
  score: number;
  matchedHeading?: string;
}

export default function DocsSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (!isInput && e.key === '/') {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      if (!loaded) {
        fetch(withBase('/docs/search-index.json'))
          .then((res) => res.json())
          .then((data: SearchEntry[]) => {
            setEntries(data);
            setLoaded(true);
          })
          .catch(() => setLoaded(true));
      }
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open, loaded]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);

    const scored: SearchResult[] = [];
    for (const entry of entries) {
      const titleLower = entry.title.toLowerCase();
      const descLower = entry.description.toLowerCase();
      const groupLower = entry.group.toLowerCase();
      const contentLower = entry.content.toLowerCase();

      let score = 0;
      let matchedHeading: string | undefined;

      for (const t of tokens) {
        let tokenMatched = false;
        if (titleLower.includes(t)) {
          score += titleLower === q ? 120 : 50;
          tokenMatched = true;
        }
        for (const h of entry.headings) {
          if (h.toLowerCase().includes(t)) {
            score += 25;
            if (!matchedHeading) matchedHeading = h;
            tokenMatched = true;
          }
        }
        if (groupLower.includes(t)) {
          score += 15;
          tokenMatched = true;
        }
        if (descLower.includes(t)) {
          score += 12;
          tokenMatched = true;
        }
        if (contentLower.includes(t)) {
          score += 5;
          tokenMatched = true;
        }
        if (!tokenMatched) {
          score = 0;
          break;
        }
      }

      if (score > 0) {
        scored.push({ ...entry, score, matchedHeading });
      }
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, 12);
  }, [query, entries]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = results[activeIndex];
      if (chosen) {
        window.location.href = withBase(`/docs/${chosen.slug}`);
      }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[4px] bg-[#16181c] hover:bg-[#1e2126] text-xs text-[#929eae] transition-colors cursor-pointer"
        aria-label="Search documentation"
      >
        <span className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#5b9bdf]" aria-hidden="true" />
          <span>Search docs...</span>
        </span>
        <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] bg-[#1e2126] text-[#7b8798]">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-[2px] flex items-start justify-center p-4 pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Search documentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="jb-modal-panel w-full max-w-xl rounded-[6px] bg-[#181a1d] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-3.5 py-3 bg-[#141619]">
              <Search className="w-4 h-4 text-[#5b9bdf] shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search titles, headings, shortcuts, or topics..."
                className="flex-1 bg-transparent text-sm text-[#e6ecf4] placeholder-[#7b8798] focus:outline-none"
                aria-label="Search query"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-[3px] text-[#8a97a8] hover:text-[#e6ecf4] hover:bg-white/5 cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {!query.trim() ? (
                <div className="px-3 py-6 text-center text-xs text-[#8a97a8]">
                  Type to search across all JBeam.editor documentation articles, headings, and
                  guides.
                </div>
              ) : results.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-[#8a97a8]">
                  No documentation pages matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <ul role="listbox" className="space-y-1">
                  {results.map((item, idx) => {
                    const active = idx === activeIndex;
                    return (
                      <li key={item.slug} role="option" aria-selected={active}>
                        <a
                          href={withBase(`/docs/${item.slug}`)}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={`flex items-start justify-between gap-3 px-3 py-2.5 rounded-[4px] transition-colors ${
                            active
                              ? 'bg-[#2b6cb0]/25 border border-[#5b9bdf]/40'
                              : 'border border-transparent hover:bg-white/5'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <FileText
                                className="w-3.5 h-3.5 text-[#5b9bdf] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-sm font-medium text-[#e6ecf4] truncate">
                                {item.title}
                              </span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] bg-[#1e2126] text-[#929eae] shrink-0">
                                {item.group}
                              </span>
                            </div>
                            {item.matchedHeading && (
                              <p className="mt-0.5 text-[11px] font-mono text-[#5b9bdf] truncate pl-5">
                                # {item.matchedHeading}
                              </p>
                            )}
                            <p className="mt-0.5 text-xs text-[#929eae] line-clamp-1 pl-5">
                              {item.description}
                            </p>
                          </div>
                          <ArrowRight
                            className="w-3.5 h-3.5 text-[#7b8798] shrink-0 mt-1"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="px-3.5 py-2 bg-[#141619] flex items-center justify-between text-[11px] font-mono text-[#7b8798]">
              <span>↑↓ Navigate · Enter Open</span>
              <span>Esc Close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
