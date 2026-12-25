import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  matchWorkspaceShortcut,
  matchAppShortcut,
  matchSettingsShortcut,
  isViewportEditableTarget,
  hasViewportModifier
} from '../src/utils/shortcutMatchers.js';

describe('Core Keyboard Shortcut Integrity (UX-04 Batch 1)', () => {
  it('matches Ctrl/Cmd+Alt+1..5 workspace switching and rejects Shift', () => {
    expect(matchWorkspaceShortcut({ ctrlKey: true, altKey: true, code: 'Digit1', key: '1' })).toBe(
      'jbeam'
    );
    expect(matchWorkspaceShortcut({ ctrlKey: true, altKey: true, code: 'Digit2', key: '2' })).toBe(
      'assembly'
    );
    expect(matchWorkspaceShortcut({ ctrlKey: true, altKey: true, code: 'Digit3', key: '3' })).toBe(
      'mechanical'
    );
    expect(matchWorkspaceShortcut({ ctrlKey: true, altKey: true, code: 'Digit4', key: '4' })).toBe(
      'systems'
    );
    expect(matchWorkspaceShortcut({ metaKey: true, altKey: true, code: 'Digit5', key: '5' })).toBe(
      'parts_library'
    );

    expect(
      matchWorkspaceShortcut({
        ctrlKey: true,
        altKey: true,
        shiftKey: true,
        code: 'Digit5',
        key: '5'
      })
    ).toBeNull();
    expect(
      matchWorkspaceShortcut({ ctrlKey: true, altKey: false, code: 'Digit5', key: '5' })
    ).toBeNull();
  });

  it('matches Ctrl/Cmd+W, Ctrl/Cmd+R, Ctrl/Cmd+S/N/O/B/J/`/\\ case-insensitively and blocks Shift/Alt leaks', () => {
    expect(matchAppShortcut({ ctrlKey: true, key: 'w' })).toBe('closeTab');
    expect(matchAppShortcut({ metaKey: true, key: 'W' })).toBe('closeTab');
    expect(matchAppShortcut({ ctrlKey: true, key: 'r' })).toBe('reloadVehicle');
    expect(matchAppShortcut({ ctrlKey: true, key: 'R' })).toBe('reloadVehicle');
    expect(matchAppShortcut({ ctrlKey: true, key: 'S' })).toBe('save');
    expect(matchAppShortcut({ ctrlKey: true, key: 'O' })).toBe('openFile');
    expect(matchAppShortcut({ ctrlKey: true, key: 'N' })).toBe('newFile');
    expect(matchAppShortcut({ ctrlKey: true, key: 'b' })).toBe('toggleLeftSidebar');
    expect(matchAppShortcut({ ctrlKey: true, key: 'j' })).toBe('toggleRightSidebar');
    expect(matchAppShortcut({ ctrlKey: true, key: '`' })).toBe('toggleBottomPanel');
    expect(matchAppShortcut({ ctrlKey: true, key: '\\' })).toBe('cycleLayout');

    // Shift and Alt combinations must NOT accidentally trigger base shortcuts
    expect(matchAppShortcut({ ctrlKey: true, shiftKey: true, key: 'S' })).toBeNull();
    expect(matchAppShortcut({ ctrlKey: true, shiftKey: true, key: 'N' })).toBeNull();
    expect(matchAppShortcut({ ctrlKey: true, shiftKey: true, key: 'O' })).toBeNull();
    expect(matchAppShortcut({ ctrlKey: true, altKey: true, key: 'b' })).toBeNull();
    expect(matchAppShortcut({ ctrlKey: true, shiftKey: true, key: 'w' })).toBeNull();
  });

  it('matches Ctrl/Cmd+, for Settings only without Shift or Alt', () => {
    expect(matchSettingsShortcut({ ctrlKey: true, key: ',' })).toBe(true);
    expect(matchSettingsShortcut({ metaKey: true, key: ',' })).toBe(true);
    expect(matchSettingsShortcut({ ctrlKey: true, shiftKey: true, key: ',' })).toBe(false);
    expect(matchSettingsShortcut({ ctrlKey: true, altKey: true, key: ',' })).toBe(false);
  });

  it('blocks modified keys from viewport single-letter tools and protects editable targets', () => {
    expect(hasViewportModifier({ ctrlKey: true, key: 'b' })).toBe(true);
    expect(hasViewportModifier({ metaKey: true, key: 'w' })).toBe(true);
    expect(hasViewportModifier({ altKey: true, key: 'f' })).toBe(true);
    expect(hasViewportModifier({ key: 'w' })).toBe(false);

    expect(isViewportEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isViewportEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isViewportEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isViewportEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(
      isViewportEditableTarget({
        tagName: 'DIV',
        closest: (sel) => (sel === '.monaco-editor' ? {} : null)
      })
    ).toBe(true);
    expect(
      isViewportEditableTarget({
        tagName: 'CANVAS',
        isContentEditable: false,
        closest: () => null
      })
    ).toBe(false);
  });

  it('does not intercept Ctrl+R in electron/main.cjs while retaining F5 reload', () => {
    const mainCjs = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf8');
    expect(mainCjs).not.toContain("input.key.toLowerCase() === 'r'");
    expect(mainCjs).toContain("if (input.key === 'F5')");
  });
});
