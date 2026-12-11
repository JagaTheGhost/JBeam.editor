/**
 * JBeam Studio - Global Multi-File Undo / Redo History Manager
 *
 * Multi-file undo/redo history manager:
 *   - Records single-file and multi-file atomic edits ({ label, entries: [{ tabId, filePath, beforeText, afterText }] })
 *   - Coalesces consecutive Monaco typing bursts per document within a short window
 *   - Works uniformly across JBeam, Assembly, and Mechanical workspaces (active or background tabs)
 */

export class HistoryManager {
  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
    this.undoStack = [];
    this.redoStack = [];
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  get undoLabel() {
    const top = this.undoStack[this.undoStack.length - 1];
    return top?.label || null;
  }

  get redoLabel() {
    const top = this.redoStack[this.redoStack.length - 1];
    return top?.label || null;
  }

  /**
   * Records a single-document edit or coalesces consecutive typing edits on the same document.
   */
  recordEdit({ tabId, filePath = null, beforeText, afterText, label = 'Edit', typing = false }) {
    if (!tabId || beforeText === undefined || afterText === undefined || beforeText === afterText) {
      return false;
    }

    const now = Date.now();
    if (typing) {
      const top = this.undoStack[this.undoStack.length - 1];
      if (
        top &&
        top.typing &&
        top.entries.length === 1 &&
        top.entries[0].tabId === tabId &&
        now - top.time < 1200
      ) {
        top.entries[0].afterText = afterText;
        top.time = now;
        this.redoStack = [];
        return true;
      }
    }

    this.undoStack.push({
      label,
      typing: Boolean(typing),
      time: now,
      entries: [{ tabId, filePath, beforeText, afterText }]
    });
    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    return true;
  }

  /**
   * Records an atomic multi-file edit as one undo/redo step.
   */
  recordBatch(entries, label = 'Multi-file Edit') {
    if (!Array.isArray(entries)) return false;
    const merged = [];
    const byTab = new Map();

    for (const e of entries) {
      if (
        !e?.tabId ||
        e.beforeText === undefined ||
        e.afterText === undefined ||
        e.beforeText === e.afterText
      ) {
        continue;
      }
      const existing = byTab.get(e.tabId);
      if (existing) {
        existing.afterText = e.afterText;
      } else {
        const clone = {
          tabId: e.tabId,
          filePath: e.filePath || null,
          beforeText: e.beforeText,
          afterText: e.afterText
        };
        byTab.set(e.tabId, clone);
        merged.push(clone);
      }
    }

    if (merged.length === 0) return false;

    this.undoStack.push({
      label,
      typing: false,
      time: Date.now(),
      entries: merged
    });
    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    return true;
  }

  undo() {
    const group = this.undoStack.pop();
    if (!group) return null;
    this.redoStack.push(group);
    return group;
  }

  redo() {
    const group = this.redoStack.pop();
    if (!group) return null;
    this.undoStack.push(group);
    return group;
  }
}
