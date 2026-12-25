import React, { useState, useMemo } from 'react';
import { SettingsIcon, CubeIcon, CodeIcon, FolderIcon } from './Icons.jsx';
import { DEFAULT_APP_SETTINGS } from '../utils/appSettings.js';
import { Modal, Input, Button } from './ui/index.js';
import { CATEGORIES, CATEGORY_KEYS } from './settings/SettingsControls.jsx';
import { SettingsCategoryPanels } from './settings/SettingsCategoryPanels.jsx';
import './settings/settingsModal.css';

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetBetaNotice = null,
  onOpenPrivacyPolicy = null,
  onOpenLegalDoc = null,
  onOpenAbout = null,
  legalStatus = null,
  variant = 'modal'
}) {
  const [activeCategory, setActiveCategory] = useState('viewport');
  const [searchQuery, setSearchQuery] = useState('');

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

  const renderCategoryIcon = (id) => {
    if (id === 'viewport') return <CubeIcon size={14} />;
    if (id === 'editor') return <CodeIcon size={14} />;
    if (id === 'general') return <FolderIcon size={14} />;
    return <SettingsIcon size={14} />;
  };

  const searchInput = (
    <Input
      type="search"
      size="sm"
      value={searchQuery}
      onChange={(e) => setSearchQuery(e.target.value)}
      onClear={() => setSearchQuery('')}
      placeholder="Filter settings..."
      aria-label="Filter settings"
      wrapperClassName="settings-search-input-wrap"
    />
  );

  const settingsBody = (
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
              aria-current={isSelected ? 'page' : undefined}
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
        onOpenPrivacyPolicy={onOpenPrivacyPolicy}
        onOpenLegalDoc={onOpenLegalDoc}
        onOpenAbout={onOpenAbout}
        legalStatus={legalStatus}
      />
    </div>
  );

  const footerActions = (
    <>
      <Button
        variant="secondary"
        size="md"
        onClick={() => onUpdateSettings({ ...DEFAULT_APP_SETTINGS })}
      >
        Reset All to Defaults
      </Button>
      <Button
        variant={variant === 'tab' ? 'secondary' : 'primary'}
        size="md"
        onClick={onClose}
      >
        {variant === 'tab' ? 'Close Tab' : 'Done'}
      </Button>
    </>
  );

  if (variant === 'tab') {
    if (!isOpen) return null;
    return (
      <div className="settings-tab-page">
        <div className="modal-header">
          <div className="settings-header-left">
            <div className="modal-title-row">
              <SettingsIcon size={17} className="modal-icon" />
              <h3 className="modal-title">JBeam Studio Settings</h3>
            </div>
            <div className="settings-search-box">{searchInput}</div>
          </div>
        </div>
        {settingsBody}
        <div className="modal-footer settings-footer">{footerActions}</div>
      </div>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="JBeam Studio Settings"
      icon={<SettingsIcon size={17} className="modal-icon" />}
      size="xl"
      className="settings-modal-shell"
      footer={footerActions}
    >
      <div className="settings-modal-search-bar">{searchInput}</div>
      {settingsBody}
    </Modal>
  );
}

export default SettingsModal;
