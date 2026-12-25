import React, { useMemo, useRef } from 'react';
import { Modal, Button } from '../../components/ui/index.js';
import { LEGAL_DOCUMENTS, LEGAL_DOCUMENT_ORDER, getLegalDocument } from './legalDocuments.js';
import './legalModals.css';

function slugifyHeading(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function extractSectionHeadings(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const headings = [];
  let inCode = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (!inCode && line.startsWith('## ')) {
      const title = line.slice(3).trim();
      headings.push({ title, id: slugifyHeading(title) });
    }
  }
  return headings;
}

function renderInline(text, onOpenDoc) {
  const parts = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      parts.push(<strong key={key++}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(<code key={key++}>{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith('[')) {
      const m = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        const [, label, href] = m;
        if (href.includes('PRIVACY_POLICY.md')) {
          parts.push(
            <button
              key={key++}
              type="button"
              className="legal-inline-link-btn"
              onClick={() => onOpenDoc?.('privacy')}
            >
              {label}
            </button>
          );
        } else if (href.includes('TERMS_OF_USE.md')) {
          parts.push(
            <button
              key={key++}
              type="button"
              className="legal-inline-link-btn"
              onClick={() => onOpenDoc?.('terms')}
            >
              {label}
            </button>
          );
        } else if (href.includes('THIRD_PARTY_NOTICES.md')) {
          parts.push(
            <button
              key={key++}
              type="button"
              className="legal-inline-link-btn"
              onClick={() => onOpenDoc?.('notices')}
            >
              {label}
            </button>
          );
        } else if (href.endsWith('LICENSE')) {
          parts.push(
            <button
              key={key++}
              type="button"
              className="legal-inline-link-btn"
              onClick={() => onOpenDoc?.('license')}
            >
              {label}
            </button>
          );
        } else if (href.startsWith('https://') || href.startsWith('mailto:')) {
          parts.push(
            <a
              key={key++}
              href={href}
              onClick={(e) => {
                if (href.startsWith('https://') && window.jbeamAPI?.openExternalUrl) {
                  e.preventDefault();
                  window.jbeamAPI.openExternalUrl(href);
                }
              }}
              target="_blank"
              rel="noreferrer"
            >
              {label}
            </a>
          );
        } else {
          parts.push(label);
        }
      }
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderMarkdownBlocks(markdown, onOpenDoc) {
  const lines = String(markdown || '').split(/\r?\n/);
  const nodes = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      nodes.push(
        <pre key={key++}>
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const headerCells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(
          lines[i]
            .split('|')
            .slice(1, -1)
            .map((c) => c.trim())
        );
        i++;
      }
      nodes.push(
        <table key={key++}>
          <thead>
            <tr>
              {headerCells.map((h, idx) => (
                <th key={idx}>{renderInline(h, onOpenDoc)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx}>{renderInline(cell, onOpenDoc)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
      continue;
    }

    if (line.startsWith('# ')) {
      nodes.push(<h1 key={key++}>{renderInline(line.slice(2), onOpenDoc)}</h1>);
      i++;
    } else if (line.startsWith('## ')) {
      const headingText = line.slice(3).trim();
      nodes.push(
        <h2 key={key++} id={`legal-sec-${slugifyHeading(headingText)}`}>
          {renderInline(headingText, onOpenDoc)}
        </h2>
      );
      i++;
    } else if (line.startsWith('### ')) {
      nodes.push(<h3 key={key++}>{renderInline(line.slice(4), onOpenDoc)}</h3>);
      i++;
    } else if (line.trim() === '---') {
      nodes.push(<hr key={key++} />);
      i++;
    } else if (line.startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      nodes.push(
        <blockquote key={key++}>{renderInline(quoteLines.join(' '), onOpenDoc)}</blockquote>
      );
    } else if (/^[-*]\s+/.test(line.trim())) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      nodes.push(
        <ul key={key++}>
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it, onOpenDoc)}</li>
          ))}
        </ul>
      );
    } else if (/^\d+\.\s+/.test(line.trim())) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      nodes.push(
        <ol key={key++}>
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it, onOpenDoc)}</li>
          ))}
        </ol>
      );
    } else if (line.trim() === '') {
      i++;
    } else {
      const para = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !lines[i].startsWith('#') &&
        !lines[i].startsWith('> ') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].startsWith('|') &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        para.push(lines[i]);
        i++;
      }
      nodes.push(<p key={key++}>{renderInline(para.join(' '), onOpenDoc)}</p>);
    }
  }

  return nodes;
}

export function LegalDocumentModal({ docId, isOpen, onClose, onSelectDoc = null }) {
  const viewerRef = useRef(null);
  const doc = getLegalDocument(docId);
  const headings = useMemo(() => (doc ? extractSectionHeadings(doc.content) : []), [doc]);

  if (!isOpen || !doc) return null;

  const handleJumpSection = (secId) => {
    const container = viewerRef.current;
    if (!container) return;
    const target = container.querySelector(`#legal-sec-${secId}`);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  const handleSwitchDoc = (nextId) => {
    if (viewerRef.current) {
      viewerRef.current.scrollTop = 0;
    }
    onSelectDoc?.(nextId);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="legal-doc-header-meta">
          <span>{doc.title}</span>
          <span className="legal-doc-type-pill">{doc.docType}</span>
          <span className="legal-doc-version-pill">
            {doc.version && /^\d/.test(doc.version) ? `v${doc.version}` : doc.version}
          </span>
        </div>
      }
      size="xl"
      className="legal-modal-shell"
      footer={
        <Button variant="primary" size="md" onClick={onClose}>
          Back to Application
        </Button>
      }
    >
      <div className="legal-doc-layout">
        <aside className="legal-doc-sidebar">
          {onSelectDoc && (
            <div>
              <div className="legal-sidebar-heading">Documents</div>
              <nav className="legal-doc-switcher" aria-label="Legal documents">
                {LEGAL_DOCUMENT_ORDER.map((id) => {
                  const item = LEGAL_DOCUMENTS[id];
                  const active = id === doc.id;
                  const ver =
                    item.version && /^\d/.test(item.version) ? `v${item.version}` : item.version;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      className={`legal-doc-tab-btn ${active ? 'active' : ''}`}
                      onClick={() => handleSwitchDoc(id)}
                    >
                      <span>{item.title}</span>
                      <span className="legal-doc-tab-ver">{ver}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          {headings.length > 1 && (
            <nav className="legal-toc-sidebar" aria-label="Section navigation">
              <div className="legal-sidebar-heading">On This Page</div>
              {headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="legal-toc-btn"
                  onClick={() => handleJumpSection(h.id)}
                >
                  {h.title}
                </button>
              ))}
            </nav>
          )}
        </aside>

        <div
          ref={viewerRef}
          className="legal-doc-viewer"
          role="region"
          aria-label={`${doc.title} content`}
          tabIndex={0}
        >
          <div className="legal-doc-prose">
            {renderMarkdownBlocks(doc.content, handleSwitchDoc)}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default LegalDocumentModal;
