import React, { useState, useEffect, useMemo } from 'react';
import {
  CloseIcon,
  SettingsIcon,
  CubeIcon,
  CodeIcon,
  FolderIcon
} from './Icons.jsx';
import { DEFAULT_APP_SETTINGS } from '../utils/appSettings.js';
import { CATEGORIES, CATEGORY_KEYS } from './settings/SettingsControls.jsx';
import { SettingsCategoryPanels } from './settings/SettingsCategoryPanels.jsx';

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetBetaNotice = null,
  variant = 'modal'
}) {
  const [activeCategory, setActiveCategory] = useState('viewport');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen || variant === 'tab') return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, variant, onClose]);

  const s = useMemo(() => ({ ...DEFAULT_APP_SETTINGS, ...(settings || {}) }), [settings]);
  const update = (key, value) => onUpdateSettings({ ...s, [key]: value });

  const resetCategory = (catId) => {
    const keys = CATEGORY_KEYS[catId] || [];
    const next = { ...s };
    for (const k of keys) {
      next[k] = DEFAULT_APP_SETTINGS[k];
    }
    onUpdateSettings(next);
  };

  const q = searchQuery.trim().toLowerCase();
  const matches = (text) => !q || text.toLowerCase().includes(q);
  const showCat = (catId) => (q ? true : activeCategory === catId);

  if (!isOpen) return null;

  const renderCategoryIcon = (id) => {
    if (id === 'viewport') return <CubeIcon size={14} />;
    if (id === 'editor') return <CodeIcon size={14} />;
    if (id === 'general') return <FolderIcon size={14} />;
    return <SettingsIcon size={14} />;
  };

  const content = (
    <div
      className={variant === 'tab' ? 'settings-tab-page' : 'modal-container settings-modal-shell'}
      onClick={variant === 'tab' ? undefined : (e) => e.stopPropagation()}
    >
      {/* Header: Title + Left-Aligned Search + Right Close */}
      <div className="modal-header">
        <div className="settings-header-left">
          <div className="modal-title-row">
            <SettingsIcon size={17} className="modal-icon" />
            <h3 className="modal-title">JBeam Studio Settings</h3>
          </div>
          <div className="settings-search-box">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter settings..."
              className="settings-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="settings-search-clear"
                title="Clear filter"
              >
                ×
              </button>
            )}
          </div>
        </div>
        {variant !== 'tab' && (
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            title="Close Settings (Esc)"
          >
            <CloseIcon size={16} />
          </button>
        )}
      </div>

        {/* Body */}
        <div className="settings-body">
          {/* Left Category Sidebar */}
          <div className="settings-sidebar">
            {CATEGORIES.map((cat) => {
              const keys = CATEGORY_KEYS[cat.id] || [];
              const modifiedCount = keys.filter((k) => s[k] !== DEFAULT_APP_SETTINGS[k]).length;
              const isSelected = !q && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory(cat.id);
                  }}
                  className={`settings-nav-btn ${isSelected ? 'active' : ''}`}
                >
                  <span className="settings-nav-left">
                    {renderCategoryIcon(cat.id)}
                    <span>{cat.label}</span>
                  </span>
                  {modifiedCount > 0 && (
                    <span className="settings-nav-count" title={`${modifiedCount} modified`}>
                      {modifiedCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <SettingsCategoryPanels
            s={s}
            q={q}
            showCat={showCat}
            matches={matches}
            update={update}
            resetCategory={resetCategory}
            onUpdateSettings={onUpdateSettings}
            onResetBetaNotice={onResetBetaNotice}
          />
        </div>

        {/* Footer */}
        <div className="modal-footer settings-footer">
          <button
            type="button"
            className="modal-btn secondary"
            onClick={() => onUpdateSettings({ ...DEFAULT_APP_SETTINGS })}
          >
            Reset All to Defaults
          </button>
          <button
            type="button"
            className={`modal-btn ${variant === 'tab' ? 'secondary' : 'primary'}`}
            onClick={onClose}
          >
            {variant === 'tab' ? 'Close Tab' : 'Done'}
          </button>
        </div>
      </div>
  );

  if (variant === 'tab') {
    return content;
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      {content}
    </div>
  );
}

export default SettingsModal;

