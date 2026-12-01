'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { api } from '@/app/lib/api';
import Icon from '@/app/dashboard/Icon';

export default function TurnInPanel({ assignment, onTurnIn, onStatusChange }) {
  const { getToken } = useAuth();
  const [templates, setTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [unsubmitting, setUnsubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [submitted, setSubmitted] = useState(
    assignment.submission_state === 'TURNED_IN' || assignment.submission_state === 'RETURNED'
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = getToken ? await getToken() : null;
        const data = await api.getAssignmentTemplates(token);
        if (!cancelled) {
          setTemplates(data || []);
          const defaultTemplate = data?.find((template) => template.is_default);
          if (defaultTemplate) setSelectedTemplateId(defaultTemplate.id);
        }
      } catch (loadError) {
        console.error('Failed to load assignment templates:', loadError);
      }
    })();
    return () => { cancelled = true; };
  }, [getToken]);

  const handleFileChange = (event) => {
    const pickedFiles = Array.from(event.target.files || []);
    setFiles((currentFiles) => [
      ...currentFiles,
      ...pickedFiles.map((file) => ({
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
        fileObj: file,
      })),
    ]);
    event.target.value = '';
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = getToken ? await getToken() : null;
      await onTurnIn(
        assignment.id,
        selectedTemplateId,
        files.map((file) => file.fileObj),
        token
      );
      setSubmitted(true);
      setNotice('Assignment turned in to Google Classroom.');
      if (onStatusChange) onStatusChange();
    } catch (submitError) {
      setError(submitError.message || 'Turn-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsubmit = async () => {
    setUnsubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = getToken ? await getToken() : null;
      await api.unsubmitAssignment(assignment.id, token);
      setSubmitted(false);
      setNotice('Assignment unsubmitted on Google Classroom.');
      if (onStatusChange) onStatusChange();
    } catch (unsubmitError) {
      setError(unsubmitError.message || 'Could not unsubmit assignment on Google Classroom.');
    } finally {
      setUnsubmitting(false);
    }
  };

  const fieldClass = 'w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-violet focus:ring-2 focus:ring-violet/20';

  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-line bg-white p-5 shadow-sm">
      <div>
        <p className="text-xs font-semibold text-muted">Google Classroom</p>
        <h3 className="mt-1 text-base font-semibold text-ink">Submit your work</h3>
        <p className="mt-2 text-sm leading-6 text-muted">
          Attach your files and submit them directly to this assignment.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink">Attached files</span>
          <span className="text-sm text-muted">{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        </div>
        {files.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-paper px-4 py-6 text-center">
            <strong className="block text-sm font-semibold">No files attached</strong>
            <span className="mt-1 block text-xs text-muted">Choose files to include with your submission.</span>
          </div>
        ) : (
          <div className="flex max-h-48 flex-col gap-2 overflow-y-auto">
            {files.map((file, index) => (
              <div key={`${file.name}-${index}`} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Icon name="file" size={16} />
                  <span className="truncate text-sm font-medium text-ink">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted">({file.size})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFiles((currentFiles) => currentFiles.filter((_, fileIndex) => fileIndex !== index))}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-rose-bg hover:text-rose"
                  aria-label={`Remove ${file.name}`}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <label className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition hover:bg-paper">
        <span>+ Add files</span>
        <input className="sr-only" type="file" multiple onChange={handleFileChange} />
      </label>

      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Cover page template
        <select
          className={fieldClass}
          value={selectedTemplateId || ''}
          onChange={(event) => setSelectedTemplateId(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">No cover template</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name} {template.is_default ? '(Default)' : ''}
            </option>
          ))}
        </select>
      </label>

      {error && <div className="rounded-lg border border-rose-border bg-rose-bg px-4 py-3 text-sm text-rose" role="alert">{error}</div>}
      {notice && <div className="rounded-lg border border-brand-border bg-brand-bg px-4 py-3 text-sm text-brand-hover" role="status">{notice}</div>}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting || unsubmitting || files.length === 0}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-violet px-4 text-sm font-semibold text-white transition hover:bg-violet-dark disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? 'Submitting files…' : submitted ? (
          <><Icon name="upload" size={16} /> Re-submit updated files</>
        ) : (
          <><Icon name="upload" size={16} /> Turn in files to Google Classroom</>
        )}
      </button>

      {submitted && (
        <button
          type="button"
          onClick={handleUnsubmit}
          disabled={unsubmitting || submitting}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-rose-border bg-rose-bg px-4 text-sm font-semibold text-rose transition hover:bg-rose-bg/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="refresh" size={16} className={unsubmitting ? 'animate-spin' : ''} />
          <span>{unsubmitting ? 'Unsubmitting…' : 'Unsubmit on Google Classroom'}</span>
        </button>
      )}

      {assignment.url && (
        <a
          href={assignment.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-violet hover:text-violet-dark hover:underline"
        >
          Open assignment in Google Classroom <Icon name="externalLink" size={14} />
        </a>
      )}
    </section>
  );
}
