'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/app/lib/api';
import { getQueryOwnerKey } from '@/app/lib/manual-auth';
import Icon from '@/app/dashboard/Icon';
import { isExtensionInstalled, syncSelectedViaExtension, EXTENSION_VERSION } from '@/app/lib/extensionBridge';

export default function SettingsPage() {
  const { getToken, userId } = useAuth();
  const queryClient = useQueryClient();
  const ownerKey = getQueryOwnerKey(userId);
  const { user } = useUser();
  const [notificationEmailDraft, setNotificationEmailDraft] = useState(null);
  const [studentNameDraft, setStudentNameDraft] = useState(null);
  const [rollNoDraft, setRollNoDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [browserError, setBrowserError] = useState('');
  const [browserNotice, setBrowserNotice] = useState('');

  // Student Academic Profile state
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');

  const [googleBusy, setGoogleBusy] = useState(false);
  const [gcrBusy, setGcrBusy] = useState(false);
  const [extensionDetected, setExtensionDetected] = useState(false);
  const [syncOptionGcr, setSyncOptionGcr] = useState(true);
  const [syncOptionPortal, setSyncOptionPortal] = useState(true);
  const [extensionSyncBusy, setExtensionSyncBusy] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  const profileQuery = useQuery({
    queryKey: ['classroom', ownerKey, 'student-profile'],
    queryFn: async ({ signal }) => api.getStudentProfile(await api.getRequestToken(getToken), { signal, direct: true }),
  });
  const notificationEmailQuery = useQuery({
    queryKey: ['auth', ownerKey, 'notification-email'],
    queryFn: async ({ signal }) => api.getNotificationEmail(await api.getRequestToken(getToken), { signal, direct: true }),
  });
  const authStatusQuery = useQuery({
    queryKey: ['auth', ownerKey, 'status'],
    queryFn: async ({ signal }) => api.getAuthStatus(await api.getRequestToken(getToken), { signal, direct: true }),
    staleTime: 15_000,
  });
  const gcrStatusQuery = useQuery({
    queryKey: ['classroom', ownerKey, 'gcr-browser-status'],
    queryFn: async ({ signal }) => api.getClassroomBrowserStatus(await api.getRequestToken(getToken), { signal, direct: true }),
    staleTime: 10_000,
  });
  const portalStatusQuery = useQuery({
    queryKey: ['portal', ownerKey, 'settings'],
    queryFn: async ({ signal }) => api.getPortalSettings(await api.getRequestToken(getToken), { signal, direct: true }),
    staleTime: 30_000,
  });
  const { refetch: refetchGcrStatus } = gcrStatusQuery;
  const { refetch: refetchPortalStatus } = portalStatusQuery;

  const loading = profileQuery.isPending || notificationEmailQuery.isPending || authStatusQuery.isPending;
  const notificationEmail = notificationEmailDraft ?? notificationEmailQuery.data?.email ?? '';
  const studentName = studentNameDraft ?? profileQuery.data?.student_name ?? '';
  const rollNo = rollNoDraft ?? profileQuery.data?.roll_no ?? '';
  const googleConnected = Boolean(authStatusQuery.data?.google_connected);
  const googleEmail = authStatusQuery.data?.google_email || '';
  const gcrBrowserStatus = gcrStatusQuery.data ?? null;
  const portalStatus = portalStatusQuery.data ?? null;
  const settingsLoadError = [profileQuery, notificationEmailQuery, authStatusQuery]
    .find((query) => query.isError)?.error?.message;

  const loadGcrStatus = useCallback(async () => {
    try {
      return (await refetchGcrStatus()).data;
    } catch (statusError) {
      console.error('Failed to load Google Classroom browser status:', statusError);
    }
  }, [refetchGcrStatus]);

  const handleDisconnectGcrSession = async () => {
    if (!window.confirm('Disconnect the saved Google Classroom browser session?')) return;
    setGcrBusy(true);
    setError('');
    setSuccess('');
    try {
      const token = await getToken();
      await api.disconnectClassroomSession(token);
      setSuccess('Google Classroom browser session disconnected.');
      await loadGcrStatus();
    } catch (disconnectError) {
      setError(disconnectError.message || 'Could not disconnect the Google Classroom browser session.');
    } finally {
      setGcrBusy(false);
    }
  };

  useEffect(() => {
    setExtensionDetected(isExtensionInstalled());
    const onReady = () => setExtensionDetected(true);
    window.addEventListener('uniflow-companion-ready', onReady);
    const interval = setInterval(() => {
      if (isExtensionInstalled()) {
        setExtensionDetected(true);
        clearInterval(interval);
      }
    }, 1000);
    return () => {
      window.removeEventListener('uniflow-companion-ready', onReady);
      clearInterval(interval);
    };
  }, []);

  const handleExtensionSyncSelected = async (autoVisit = false) => {
    if (!syncOptionGcr && !syncOptionPortal) {
      setError('Select Google Classroom or the university portal to sync.');
      return;
    }
    setExtensionSyncBusy(true);
    setError('');
    setSuccess('');
    try {
      const token = await getToken();
      const portalAlreadyConnected = Boolean(portalStatus?.has_session_cookies || portalStatus?.session_status === 'ACTIVE');
      const result = await syncSelectedViaExtension({
        token,
        syncGcr: syncOptionGcr,
        syncPortal: syncOptionPortal,
        portalAlreadyConnected,
        forcePortal: false,
        autoVisit,
      });
      const syncedServices = [];
      if (result?.results?.gcr && !result.results.gcr.skipped) syncedServices.push('Google Classroom');
      if (result?.results?.portal && !result.results.portal.skipped) syncedServices.push('Portal');
      setSuccess(`Synced: ${syncedServices.length ? syncedServices.join(', ') : 'Selected sessions are up to date'}.`);
      await Promise.all([loadGcrStatus(), loadPortalStatus()]);
    } catch (syncError) {
      setError(syncError.message || 'Session sync failed. Check your browser sessions.');
    } finally {
      setExtensionSyncBusy(false);
    }
  };

  const handleCopyAuthToken = async () => {
    try {
      const token = await getToken();
      if (!token) throw new Error('Could not retrieve the active session token. Please sign in again.');
      await navigator.clipboard.writeText(token);
      setTokenCopied(true);
      setSuccess('Session token copied to clipboard.');
      setTimeout(() => setTokenCopied(false), 3500);
    } catch (copyError) {
      setError(copyError.message || 'Could not copy the session token.');
    }
  };
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSuccess('');
    setProfileError('');
    try {
      const token = getToken ? await getToken() : null;
      await api.updateStudentProfile({
        student_name: studentName.trim(),
        roll_no: rollNo.trim(),
      }, token);
      queryClient.setQueryData(['classroom', ownerKey, 'student-profile'], (current) => ({
        ...current,
        student_name: studentName.trim(),
        roll_no: rollNo.trim(),
      }));
      setStudentNameDraft(null);
      setRollNoDraft(null);
      setProfileSuccess('Academic identity saved! Google Docs and terminal outputs will use this name and Reg ID.');
    } catch (err) {
      setProfileError(err.message || 'Could not save student profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConnectGoogle = async () => {
    setGoogleBusy(true);
    setError('');
    setSuccess('');
    try {
      const token = await getToken();
      const res = await api.getGoogleAuthUrl(token, '/dashboard/settings');
      if (res?.auth_url) {
        window.location.assign(res.auth_url);
      } else {
        throw new Error('Google did not return an authorization link.');
      }
    } catch (err) {
      setError(err.message || 'Could not initiate Google connection.');
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm('Disconnect Google Classroom? Automatic sync and turn-in will be paused until reconnected.')) {
      return;
    }
    setGoogleBusy(true);
    setError('');
    setSuccess('');
    try {
      const token = await getToken();
      await api.disconnectGoogle(token);
      queryClient.setQueryData(['auth', ownerKey, 'status'], (current) => ({
        ...current,
        google_connected: false,
        google_email: '',
      }));
      setSuccess('Google Classroom disconnected successfully.');
    } catch (err) {
      setError(err.message || 'Could not disconnect Google Classroom.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const [portalCookieInput, setPortalCookieInput] = useState('');
  const [syncingPortalCookie, setSyncingPortalCookie] = useState(false);

  const loadPortalStatus = useCallback(async () => {
    try {
      return (await refetchPortalStatus()).data;
    } catch (err) {
      console.error('Failed to load portal status:', err);
    }
  }, [refetchPortalStatus]);

  const handleSyncPortalCookie = async (e) => {
    if (e) e.preventDefault();
    if (!portalCookieInput.trim()) {
      setBrowserError('Please enter your portal session cookie.');
      return;
    }
    setSyncingPortalCookie(true);
    setBrowserError('');
    setBrowserNotice('');
    try {
      const token = await getToken();
      const res = await api.syncPortalCookies(portalCookieInput.trim(), null, token);
      setBrowserNotice(res?.message || 'Portal session cookie connected successfully!');
      setPortalCookieInput('');
      await loadPortalStatus();
    } catch (err) {
      setBrowserError(err.message || 'Could not sync portal session cookie.');
    } finally {
      setSyncingPortalCookie(false);
    }
  };

  const handleDisconnectPortalCookie = async () => {
    if (!window.confirm('Disconnect your university portal session cookie?')) return;
    setSyncingPortalCookie(true);
    setBrowserError('');
    setBrowserNotice('');
    try {
      const token = await getToken();
      await api.disconnectPortalCookies(token);
      setBrowserNotice('Portal session cookies disconnected.');
      await loadPortalStatus();
    } catch (err) {
      setBrowserError(err.message || 'Could not disconnect portal session cookies.');
    } finally {
      setSyncingPortalCookie(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!notificationEmail.trim()) {
      setError('Please enter an email address');
      return;
    }
    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(notificationEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const token = await getToken();
      await api.setNotificationEmail(notificationEmail.trim(), token);
      queryClient.setQueryData(['auth', ownerKey, 'notification-email'], { email: notificationEmail.trim() });
      setNotificationEmailDraft(null);
      setSuccess('Notification email saved successfully!');
    } catch (err) {
      setError(err.message || 'Could not save notification email');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to remove your notification email? You will no longer receive email alerts.')) {
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const token = await getToken();
      await api.deleteNotificationEmail(token);
      queryClient.setQueryData(['auth', ownerKey, 'notification-email'], { email: '' });
      setNotificationEmailDraft('');
      setSuccess('Notification email removed');
    } catch (err) {
      setError(err.message || 'Could not remove notification email');
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    if (!notificationEmail.trim()) {
      setError('Please save an email address first');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const token = await getToken();
      const res = await api.sendTestEmail(notificationEmail.trim(), token);
      setSuccess(res?.message || `Test email submitted to ${notificationEmail.trim()}. Check your inbox.`);
    } catch (err) {
      setError(err.message || 'Could not send test email');
    } finally {
      setSaving(false);
    }
  };

  const userEmail = user?.primaryEmailAddress?.emailAddress || 'your-email@example.com';

  return (
    <div className="mx-auto flex w-full max-w-none flex-col gap-4 pb-8 text-heading">
      <header className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-heading">Settings</h1>
        </div>
      </header>

      {error && <div className="rounded-lg border border-rose-border bg-rose-bg px-4 py-3 text-sm font-normal text-rose" role="alert">{error}</div>}
      {settingsLoadError && <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-border bg-rose-bg px-4 py-3 text-sm font-normal text-rose" role="alert"><span>Some settings could not be loaded: {settingsLoadError}</span><button type="button" className="shrink-0 underline" onClick={() => { void profileQuery.refetch(); void notificationEmailQuery.refetch(); void authStatusQuery.refetch(); }}>Retry</button></div>}
      {success && <div className="rounded-lg border border-success/30 bg-success-bg px-4 py-3 text-sm font-normal text-success" role="status">{success}</div>}
      {browserError && <div className="rounded-lg border border-rose-border bg-rose-bg px-4 py-3 text-sm font-normal text-rose" role="alert">{browserError}</div>}
      {/* Student Academic Profile Section */}
      <section className="min-w-0 rounded-xl border border-border bg-surface shadow-xs">
        <header className="border-b border-border-light px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-label">Student academic profile</p>
            <h2 className="text-lg font-semibold text-heading">Full Name & Registration ID</h2>
          </div>
          {rollNo && studentName ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-bg px-2.5 py-1 text-xs font-medium text-success border border-success/30">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> <span className="tabular-nums">{rollNo}</span> · {studentName}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-bg px-2.5 py-1 text-xs font-medium text-rose border border-rose-border">
              Profile Incomplete
            </span>
          )}
        </header>
        <div className="p-5 flex flex-col gap-4">
          <p className="rounded-lg bg-surface-secondary border border-border-light p-3 text-sm font-normal leading-relaxed text-muted">
            Used automatically on official Google Docs cover pages, Google Doc filenames (<code className="font-mono text-violet">&lt;Name&gt;_&lt;Assignment&gt;_&lt;RegID&gt;</code>), and authentic terminal execution screenshot directories.
          </p>

          {profileError && <div className="rounded-md border border-rose-border bg-rose-bg px-4 py-3 text-sm font-normal text-rose">{profileError}</div>}
          {profileSuccess && <div className="rounded-md border border-success/30 bg-success-bg px-4 py-3 text-sm font-normal text-success">{profileSuccess}</div>}

          <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div>
              <label htmlFor="studentName" className="mb-1 block text-sm font-medium text-heading">
                Full Student Name
              </label>
              <input
                type="text"
                id="studentName"
                className="w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm font-normal text-heading outline-none focus:border-violet focus:ring-2 focus:ring-violet/20"
                value={studentName}
                onChange={(e) => setStudentNameDraft(e.target.value)}
                placeholder="e.g. Ahmed Khan"
                required
              />
            </div>
            <div>
              <label htmlFor="rollNo" className="mb-1 block text-sm font-medium text-heading">
                Registration ID / Roll No
              </label>
              <input
                type="text"
                id="rollNo"
                className="w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm font-normal font-mono text-heading outline-none focus:border-violet focus:ring-2 focus:ring-violet/20"
                value={rollNo}
                onChange={(e) => setRollNoDraft(e.target.value)}
                placeholder="e.g. 232530"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingProfile || !studentName.trim() || !rollNo.trim()}
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-violet bg-violet px-4 text-sm font-medium text-white hover:bg-violet-dark disabled:opacity-55"
              >
                {savingProfile ? 'Saving…' : 'Save Academic Identity'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* University Portal Session Key Section */}
      <section className="min-w-0 rounded-xl border border-[#ebebf0] bg-white shadow-sm">
        <header className="border-b border-[#f0f0f3] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-muted">University portal connection</p>
            <h2 className="text-[13px] font-semibold text-[#343746]">Air University Session & Fast Attendance Sync</h2>
          </div>
          {portalStatus?.has_session_cookies ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f3fbf7] px-2.5 py-1 text-xs font-semibold text-[#3a8369] border border-[#d8eee4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#3a8369]" /> Connected (ASP.NET Session)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f8f8fb] px-2.5 py-1 text-xs font-medium text-[#747887] border border-[#ebebf0]">
              Not Connected
            </span>
          )}
        </header>

        <div className="flex flex-col gap-5 p-5">
          <div className="rounded-lg border border-[#e8e7f8] bg-[#faf9fe] p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-heading">Portal session sync</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#686c80] max-w-2xl">
                  Connect your Air University student portal session. Our server communicates with the portal directly in milliseconds to sync course attendance, schedules, and class updates.
                </p>
              </div>
              {portalStatus?.has_session_cookies && (
                <button
                  type="button"
                  className="rounded-md border border-[#e0c4c4] bg-white px-3 py-1.5 text-xs font-semibold text-[#a04a4a] hover:bg-[#fff5f5] disabled:opacity-55"
                  onClick={handleDisconnectPortalCookie}
                  disabled={syncingPortalCookie}
                >
                  {syncingPortalCookie ? 'Disconnectingâ€¦' : 'Disconnect Portal Session'}
                </button>
              )}
            </div>

            <form onSubmit={handleSyncPortalCookie} className="mt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                id="portalCookieInputMain"
                type="text"
                placeholder="Paste portal session key (ASP.NET_SessionId or cookie header)"
                className="flex-1 rounded-md border border-[#d6d4f0] bg-white px-3 py-2 text-xs font-mono text-[#292d3a] placeholder:text-[#9fa3b5] focus:border-[#6657d9] focus:outline-none"
                value={portalCookieInput}
                onChange={(e) => setPortalCookieInput(e.target.value)}
                disabled={syncingPortalCookie}
              />
              <button
                type="submit"
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-[#6657d9] bg-[#6657d9] px-4 text-xs font-semibold text-white hover:bg-[#5142c1] disabled:opacity-55"
                disabled={syncingPortalCookie || !portalCookieInput.trim()}
              >
                {syncingPortalCookie ? 'Syncingâ€¦' : portalStatus?.has_session_cookies ? 'Update Session' : 'Connect & Sync Portal'}
              </button>
            </form>

            <div className="rounded-md border border-[#ececf4] bg-white p-3 text-xs text-[#6e7284]">
              <p className="font-semibold text-[#4b4e60]">How to copy your portal session key in 5 seconds:</p>
              <ol className="mt-1.5 list-decimal pl-4 space-y-1">
                <li>Log in to <a href="https://portals.au.edu.pk/students/" target="_blank" rel="noreferrer" className="text-[#6657d9] underline font-medium">portals.au.edu.pk/students/</a> in your browser.</li>
                <li>Press <kbd className="rounded bg-[#f0f0f4] px-1 py-0.5 font-mono text-[11px]">F12</kbd> (Inspect) â†’ click <strong>Application</strong> (or <strong>Storage</strong> in Firefox).</li>
                <li>On the left panel, click <strong>Cookies</strong> â†’ <strong>https://portals.au.edu.pk</strong>.</li>
                <li>Copy the value of <strong>ASP.NET_SessionId</strong> and paste it above!</li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-[#ebebf0] bg-white shadow-sm">
        <header className="flex items-center justify-between gap-3.5 border-b border-[#f0f0f3] px-5 py-4">
          <div>
            <p className="text-xs font-medium text-muted">Email notifications</p>
            <h2 className="text-[13px] font-semibold text-[#343746]">Alert Email Address</h2>
          </div>
        </header>
        <div className="p-5">
          <p className="mb-4 rounded-lg bg-[#f6f5ff] px-3 py-2.5 text-xs leading-relaxed text-[#77729b]">
            Enter an email address to receive alerts for assignment deadlines, grade updates, 
            class changes, and other important notifications from Uniflow.
          </p>

          <form onSubmit={handleSave} className="flex max-w-[480px] flex-col gap-4">
            <div>
              <label htmlFor="notificationEmail" className="mb-1 block text-xs font-medium text-[#696d7d]">
                Notification Email
              </label>
              <input
                type="email"
                id="notificationEmail"
                className="w-full rounded-md border border-[#e4e4eb] bg-white px-3 py-2 text-xs text-[#343746] outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-50"
                value={notificationEmail}
                onChange={(e) => setNotificationEmailDraft(e.target.value)}
                placeholder="your-email@university.edu.pk"
                disabled={saving || loading}
                autoComplete="email"
                required
              />
              <small className="mt-1 block text-xs text-[#9295a2]">
                This email will be used for all Uniflow alerts. Your Clerk account email: <strong>{userEmail}</strong>
              </small>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-[#6657d9] bg-[#6657d9] px-3 text-xs font-semibold text-white hover:bg-[#5142c1] disabled:cursor-not-allowed disabled:opacity-55"
                disabled={saving || loading}
              >
                {saving ? 'Savingâ€¦' : 'Save Email'}
              </button>

              {notificationEmail && (
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center justify-center rounded-md border border-[#e5e5ec] bg-white px-3 text-xs font-semibold text-[#5c6070] hover:bg-[#f8f8fb] disabled:opacity-55"
                  onClick={handleTestEmail}
                  disabled={saving || loading}
                >
                  {saving ? 'Sendingâ€¦' : 'Send Test Email'}
                </button>
              )}

              {notificationEmail && (
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center justify-center rounded-md border border-[#f0dada] bg-white px-3 text-xs font-semibold text-[#b34d4d] hover:bg-[#fff4f4] disabled:opacity-55"
                  onClick={handleDelete}
                  disabled={saving || loading}
                >
                  {saving ? 'Removingâ€¦' : 'Remove Email'}
                </button>
              )}
            </div>
          </form>

          {notificationEmail && (
            <div className="mt-6 flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-green-100 text-green-700"><Icon name="checkCircle" size={19} /></span>
              <div className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="text-neutral-600">Current notification email</span>
                <strong className="break-all text-sm text-neutral-900">{notificationEmail}</strong>
                <small className="text-neutral-500">You will receive alerts at this address</small>
              </div>
            </div>
          )}

          {!notificationEmail && (
            <div className="mt-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-100 text-red-700"><Icon name="alert" size={19} /></span>
              <div className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="text-neutral-600">No notification email configured</span>
                <strong className="text-sm text-neutral-900">You won&apos;t receive email alerts</strong>
                <small className="text-neutral-500">Add an email above to enable notifications</small>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-[#ebebf0] bg-white shadow-sm">
        <header className="flex items-center justify-between gap-3.5 border-b border-[#f0f0f3] px-5 py-4">
          <div>
            <p className="text-xs font-medium text-muted">Account & integrations</p>
            <h2 className="text-[13px] font-semibold text-[#343746]">Connected Services & Disconnect Controls</h2>
          </div>
        </header>
        <div className="p-5">
          <p className="mb-4 text-xs text-[#858998]">
            Connect Google Classroom and your university portal to keep coursework and attendance up to date.
          </p>
          <div className="flex flex-col divide-y divide-[#f1f1f4]">
            {/* 1. Google Classroom (GCR) */}
            <article className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0">
              <div className="flex items-start sm:items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f0edff] text-[#6657d9]">
                  <Icon name="school" size={18} />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-semibold text-[#414553]">Google Classroom (GCR)</strong>
                    {googleConnected ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf7f1] px-2 py-0.5 text-[11px] font-semibold text-[#438a71]">
                        <span className="size-1.5 rounded-full bg-[#438a71]" /> Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f8f8fb] px-2 py-0.5 text-[11px] font-medium text-[#747887] border border-[#ebebf0]">
                        <span className="size-1.5 rounded-full bg-[#9fa3b5]" /> Disconnected
                      </span>
                    )}
                  </div>
                  <small className="text-xs text-[#9295a2]">
                    {googleConnected
                      ? (googleEmail ? `${googleEmail} Â· Syncs courses, slides, announcements & turn-in` : 'Connected Â· Syncs courses, slides, announcements & turn-in')
                      : 'Connect your student Google account to sync courses, slides, announcements, and submit work.'}
                  </small>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pl-12 sm:pl-0">
                {googleConnected ? (
                  <>
                    <button
                      type="button"
                      onClick={handleConnectGoogle}
                      disabled={googleBusy}
                      className="inline-flex min-h-8 items-center justify-center rounded-md border border-[#e5e5ec] bg-white px-3 text-xs font-semibold text-[#5c6070] hover:bg-[#f8f8fb] disabled:opacity-55"
                      title="Re-authorize Google Classroom or refresh permissions"
                    >
                      {googleBusy ? 'Workingâ€¦' : 'Reconnect'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectGoogle}
                      disabled={googleBusy}
                      className="inline-flex min-h-8 items-center justify-center rounded-md border border-[#f0dada] bg-white px-3 text-xs font-semibold text-[#b34d4d] hover:bg-[#fff4f4] disabled:opacity-55"
                      title="Disconnect Google Classroom"
                    >
                      {googleBusy ? 'Disconnectingâ€¦' : 'Disconnect GCR'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectGoogle}
                    disabled={googleBusy}
                    className="inline-flex min-h-8 items-center justify-center rounded-md border border-[#6657d9] bg-[#6657d9] px-3.5 text-xs font-semibold text-white hover:bg-[#5142c1] disabled:opacity-55"
                  >
                    {googleBusy ? 'Connectingâ€¦' : 'Connect Google Classroom'}
                  </button>
                )}
              </div>
            </article>

            {/* 2. University Portal (Air University) */}
            <article className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
              <div className="flex items-start sm:items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f0edff] text-[#6657d9]">
                  <Icon name="globe" size={18} />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-semibold text-[#414553]">University Student Portal</strong>
                    {portalStatus?.has_session_cookies || portalStatus?.session_status === 'ACTIVE' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf7f1] px-2 py-0.5 text-[11px] font-semibold text-[#438a71]">
                        <span className="size-1.5 rounded-full bg-[#438a71]" /> Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f8f8fb] px-2 py-0.5 text-[11px] font-medium text-[#747887] border border-[#ebebf0]">
                        <span className="size-1.5 rounded-full bg-[#9fa3b5]" /> Disconnected
                      </span>
                    )}
                  </div>
                  <small className="text-xs text-[#9295a2]">
                    {portalStatus?.has_session_cookies || portalStatus?.session_status === 'ACTIVE'
                      ? 'ASP.NET session active Â· Live timetable, attendance records, and section schedules synced'
                      : 'Sync your timetable, class schedule, and real-time attendance stats via session cookies.'}
                  </small>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pl-12 sm:pl-0">
                {portalStatus?.has_session_cookies || portalStatus?.session_status === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={handleDisconnectPortalCookie}
                    disabled={syncingPortalCookie}
                    className="inline-flex min-h-8 items-center justify-center rounded-md border border-[#f0dada] bg-white px-3 text-xs font-semibold text-[#b34d4d] hover:bg-[#fff4f4] disabled:opacity-55"
                  >
                    {syncingPortalCookie ? 'Disconnectingâ€¦' : 'Disconnect Portal'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const portalInput = document.getElementById('portalCookieInputMain');
                      if (portalInput) {
                        portalInput.scrollIntoView({ behavior: 'smooth' });
                        portalInput.focus();
                      }
                    }}
                    className="inline-flex min-h-8 items-center justify-center rounded-md border border-[#6657d9] bg-[#6657d9] px-3.5 text-xs font-semibold text-white hover:bg-[#5142c1]"
                  >
                    Connect Portal
                  </button>
                )}
              </div>
            </article>

            {/* 3. Clerk Account */}
            <article className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 last:pb-0">
              <div className="flex items-start sm:items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f0edff] text-[#6657d9]">
                  <Icon name="user" size={18} />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-semibold text-[#414553]">Clerk Security Account</strong>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf7f1] px-2 py-0.5 text-[11px] font-semibold text-[#438a71]">
                      <span className="size-1.5 rounded-full bg-[#438a71]" /> Active
                    </span>
                  </div>
                  <small className="text-xs text-[#9295a2]">{userEmail} Â· Primary Single Sign-On</small>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
          DEDICATED SECTION: UNIFLOW ACADEMIC COMPANION EXTENSION
          Separate, dedicated card to download and configure extension anytime
      â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <section id="companion-extension" className="min-w-0 rounded-xl border border-violet/30 bg-white shadow-sm overflow-hidden">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-light bg-surface px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet text-white font-bold text-sm shadow-xs">
              U
            </span>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-violet">Chrome companion</p>
                <span className="rounded-full bg-violet-light px-2 py-0.5 text-[10px] font-bold text-violet">v{EXTENSION_VERSION}</span>
              </div>
              <h2 className="text-[14px] font-semibold text-[#343746]">Uniflow Academic Companion Extension</h2>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/uniflow-companion.zip"
              download="uniflow-companion.zip"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-violet px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-violet-dark transition"
              title="Download uniflow-companion.zip package anytime"
            >
              <Icon name="download" size={14} />
              <span>Download Extension (.zip)</span>
            </a>
            {extensionDetected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                <span className="size-2 rounded-full bg-emerald-600 animate-pulse" /> Active in Chrome
              </span>
            ) : (
              <span className="text-xs text-muted">Not detected in this browser</span>
            )}
          </div>
        </header>

        <div className="p-5 flex flex-col gap-4">
          {/* Informational Callout & Direct Download */}
          <div className="rounded-xl border border-violet/15 bg-violet-light/25 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <strong className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <span>Sync Google Classroom and portal sessions</span>
              </strong>
              <p className="text-[11px] text-muted leading-relaxed max-w-2xl">
                Google blocks automated cloud browsers from logging in directly with <em>&quot;This browser or app may not be secure&quot;</em>. 
                The Companion Extension can copy active Google Classroom or portal sessions from this Chrome profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href="/uniflow-companion.zip"
                download="uniflow-companion.zip"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-violet/30 bg-white px-3 py-1 text-xs font-semibold text-violet hover:bg-violet-light/50 transition"
              >
                <Icon name="download" size={13} />
                <span>Download .zip</span>
              </a>
            </div>
          </div>

          {/* Quick Setup Instructions (3 Steps) */}
          <div className="rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-ink">How to Load / Update in Chrome (15 Seconds):</span>
              <span className="text-[10px] text-muted font-mono">Folder: extension/</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] text-muted">
              <div className="rounded-lg bg-white border border-line p-2.5">
                <span className="font-bold text-violet mr-1">1.</span>
                Download & unzip <code className="font-mono bg-paper px-1 py-0.5 rounded text-ink border border-line">uniflow-companion.zip</code> (or use local <code className="font-mono text-ink">extension/</code> folder).
              </div>
              <div className="rounded-lg bg-white border border-line p-2.5">
                <span className="font-bold text-violet mr-1">2.</span>
                Open <code className="font-mono bg-paper px-1 py-0.5 rounded text-ink border border-line">chrome://extensions</code> and toggle <strong>Developer mode</strong> (top-right).
              </div>
              <div className="rounded-lg bg-white border border-line p-2.5">
                <span className="font-bold text-violet mr-1">3.</span>
                Click <strong>Load unpacked</strong> and pick the folder (or click Reload if already installed).
              </div>
            </div>
          </div>

          {/* Service Selection Checkboxes */}
          <div>
            <span className="text-xs font-semibold text-ink block mb-2">Select Services to Synchronize:</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* 1. GCR */}
              <label className="flex items-start gap-2.5 rounded-lg border border-line bg-white p-3 cursor-pointer hover:border-violet/40 transition">
                <input
                  type="checkbox"
                  checked={syncOptionGcr}
                  onChange={(e) => setSyncOptionGcr(e.target.checked)}
                  className="mt-0.5 accent-violet cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <strong className="text-xs font-semibold text-ink">Classroom</strong>
                    {gcrBrowserStatus?.has_synced_session ? (
                      <span className="text-[10px] text-emerald-700 font-bold">âœ“ Synced</span>
                    ) : (
                      <span className="text-[10px] text-amber-700 font-semibold">Needs Sync</span>
                    )}
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">Google Classroom session</span>
                </div>
              </label>

              {/* 3. Portal */}
              <label className="flex items-start gap-2.5 rounded-lg border border-line bg-white p-3 cursor-pointer hover:border-violet/40 transition">
                <input
                  type="checkbox"
                  checked={syncOptionPortal}
                  onChange={(e) => setSyncOptionPortal(e.target.checked)}
                  className="mt-0.5 accent-violet cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <strong className="text-xs font-semibold text-ink">Uni Portal</strong>
                    {portalStatus?.has_session_cookies || portalStatus?.session_status === 'ACTIVE' ? (
                      <span className="text-[10px] text-emerald-700 font-bold">âœ“ Active</span>
                    ) : (
                      <span className="text-[10px] text-amber-700 font-semibold">Needs Sync</span>
                    )}
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">
                    {portalStatus?.has_session_cookies ? 'Kept connected (skipped)' : 'Timetable & attendance'}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ecebf8]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExtensionSyncSelected(false)}
                disabled={extensionSyncBusy || !extensionDetected}
                className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-violet px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-violet-dark disabled:opacity-50"
              >
                <Icon name="upload" size={13} />
                <span>{extensionSyncBusy ? 'Syncingâ€¦' : '1-Click Allow & Sync Selected'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExtensionSyncSelected(true)}
                disabled={extensionSyncBusy || !extensionDetected}
                className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-paper disabled:opacity-50"
                title="Visits necessary URLs and captures missing sessions"
              >
                <Icon name="externalLink" size={13} />
                <span>{extensionSyncBusy ? 'Auto-Visitingâ€¦' : 'Auto-Visit & Extract'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyAuthToken}
                className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-paper"
                title="Copy a fresh, active Clerk session token to paste into the Companion Extension popup"
              >
                <Icon name="copy" size={13} />
                <span>{tokenCopied ? 'âœ“ Copied Token!' : 'Copy Fresh Token'}</span>
              </button>
            </div>

            {gcrBrowserStatus?.has_synced_session && (
              <button
                type="button"
                onClick={handleDisconnectGcrSession}
                disabled={gcrBusy}
                className="rounded-md border border-[#e0c4c4] bg-white px-2.5 py-1 text-xs font-semibold text-[#a04a4a] hover:bg-[#fff5f5] disabled:opacity-55"
              >
                {gcrBusy ? 'Disconnectingâ€¦' : 'Disconnect GCR Session'}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-[#ebebf0] bg-white shadow-sm">
        <header className="flex items-center justify-between gap-3.5 border-b border-[#f0f0f3] px-5 py-4">
          <div>
            <p className="text-xs font-semibold  text-[#858998]">Notification types</p>
            <h2 className="text-[13px] font-semibold text-[#343746]">What you&apos;ll be notified about</h2>
          </div>
        </header>
        <div className="p-5">
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>Assignment due date reminders</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>New assignment posted notifications</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>Grade updates and feedback</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>Class schedule changes (cancellations, room changes)</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>Exam and quiz announcements</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>University portal grade sync results</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg bg-neutral-50 p-3">
              <Icon name="checkCircle" size={18} className="text-green-600" />
              <span>AI solution generation completion</span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
