import React from 'react';
import { PortalIcon } from './PortalIcon';

export function HeaderHero({
  user,
  hero,
  branding,
  currentPageLabel,
  onToggleSidebar,
  theme,
  setTheme,
  onSignOut,
  branchOptions = [],
  selectedBranch = '',
  onSelectBranch = null,
  onPreviewDailyReport = null,
  dailyReportRole = '',
  dailyReportReceptionists = [],
}) {
  const [isProfileMenuOpen, setIsProfileMenuOpen] = React.useState(false);
  const [reportLoading, setReportLoading] = React.useState(false);
  const [reportError, setReportError] = React.useState('');
  const [reportDate, setReportDate] = React.useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [selectedReceptionist, setSelectedReceptionist] = React.useState('');
  const canOpenReport = typeof onPreviewDailyReport === 'function';

  React.useEffect(() => {
    if (dailyReportReceptionists.length && !dailyReportReceptionists.some((item) => String(item.id) === selectedReceptionist)) {
      setSelectedReceptionist(String(dailyReportReceptionists[0].id));
    }
  }, [dailyReportReceptionists, selectedReceptionist]);
  const profileMenuRef = React.useRef(null);
  const heroProfileName = String(user?.last_name || '').trim() || user.name;
  const heroStyle = branding?.heroImage
    ? { '--portal-hero-wallpaper': `url("${branding.heroImage}")` }
    : undefined;

  React.useEffect(() => {
    function handleClickOutside(event) {
      if (!profileMenuRef.current?.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="portal-header">
      <div className="portal-hero" style={heroStyle}>
        <div className="portal-hero-main">
          <div className="portal-hero-copy">
            <button
              aria-label="Open navigation menu"
              className="sidebar-toggle"
              onClick={onToggleSidebar}
              type="button"
            >
              <PortalIcon className="nav-icon" name="menu" />
            </button>
            <p className="eyebrow">{hero.eyebrow}</p>
            <h2>{heroProfileName}</h2>
            <div className="portal-hero-meta">
              {typeof onSelectBranch === 'function' ? (
                <label className="portal-hero-branch portal-hero-branch-select" htmlFor="portal-branch-select">
                  <span>Branch</span>
                  <select
                    id="portal-branch-select"
                    onChange={(event) => onSelectBranch(event.target.value)}
                    value={selectedBranch}
                  >
                    <option value="">All branches</option>
                    {branchOptions.map((branch) => (
                      <option key={branch} value={branch}>
                        {branch}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="portal-hero-branch">{user.branch || 'Main clinic'}</span>
              )}
              <span className="portal-hero-role">{user.roleLabel}</span>
            </div>
            <div className="portal-hero-page">
              <strong>{currentPageLabel || 'Dashboard'}</strong>
              <p className="header-copy">{hero.title}</p>
              <p className="header-copy">{hero.body}</p>
            </div>
          </div>

          <div className="header-actions portal-hero-actions">
            {canOpenReport ? (
              <div className="portal-hero-report-controls">
                {dailyReportRole === 'admin' ? (
                  <label className="portal-hero-report-field">
                    <span>Receptionist</span>
                    <select onChange={(event) => setSelectedReceptionist(event.target.value)} value={selectedReceptionist}>
                      {dailyReportReceptionists.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    </select>
                  </label>
                ) : null}
                <label className="portal-hero-report-field">
                  <span>Report date</span>
                  <input onChange={(event) => setReportDate(event.target.value)} type="date" value={reportDate} />
                </label>
                <button
                  className="ghost-button portal-hero-report-button"
                  disabled={reportLoading || (dailyReportRole === 'admin' && !selectedReceptionist)}
                  onClick={async () => {
                    setReportLoading(true);
                    setReportError('');
                    try {
                      await onPreviewDailyReport(reportDate, dailyReportRole === 'admin' ? selectedReceptionist : '');
                    } catch (error) {
                      setReportError(error instanceof Error ? error.message : 'Unable to open the daily report.');
                    } finally {
                      setReportLoading(false);
                    }
                  }}
                  title="Preview detailed receptionist activity before saving as PDF"
                  type="button"
                >
                  <PortalIcon className="nav-icon" name="reports" />
                  <span>{reportLoading ? 'Loading…' : 'Preview report'}</span>
                </button>
              </div>
            ) : null}
            {reportError ? <span aria-live="polite" className="portal-hero-report-error" role="alert">{reportError}</span> : null}
            <button
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="theme-toggle icon-button"
              onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              type="button"
            >
              <PortalIcon className="nav-icon" name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>

            <div className="profile-menu-shell" ref={profileMenuRef}>
              <button
                aria-expanded={isProfileMenuOpen}
                aria-haspopup="menu"
                className="profile-chip"
                onClick={() => setIsProfileMenuOpen((current) => !current)}
                type="button"
              >
                <div className="profile-chip-avatar">
                  {user.profileImage ? (
                    <img alt={user.name} className="profile-chip-photo" src={user.profileImage} />
                  ) : (
                    <span className="profile-chip-initial">{user.name.slice(0, 1)}</span>
                  )}
                </div>
                <div className="profile-chip-copy">
                  <strong>{String(user.name || '').split(' ')[0] || 'Profile'}</strong>
                  <span>{user.roleLabel}</span>
                </div>
                <PortalIcon className={isProfileMenuOpen ? 'profile-chevron open' : 'profile-chevron'} name="chevron-down" />
              </button>

              {isProfileMenuOpen ? (
                <div className="profile-dropdown" role="menu">
                  <button
                    className="profile-dropdown-item danger"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      onSignOut();
                    }}
                    type="button"
                  >
                    <PortalIcon className="nav-icon" name="logout" />
                    <span>Logout</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
