import React, { useEffect, useState } from 'react';
import { AudioLines } from 'lucide-react';
import './guide-card.css';

export type GuideStatus = { shortcut: string; stopShortcut: boolean; open: boolean };
export type GuideBridge = { guideStatus?: () => Promise<GuideStatus>; guideOpen?: () => Promise<void>; onGuideChanged?: (callback: (status: GuideStatus) => void) => (() => void) };

export function GuideCard() {
  const [status, setStatus] = useState<GuideStatus | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let alive = true;
    void window.bebo?.guideStatus?.().then(value => { if (alive) setStatus(value); }).catch(() => {});
    const off = window.bebo?.onGuideChanged?.(setStatus);
    return () => { alive = false; off?.(); };
  }, []);
  if (!status) return null;
  async function open() {
    setProblem('');
    try { await window.bebo?.guideOpen?.(); }
    catch (error) { setProblem(String(error).replace(/^Error: (?:Error invoking remote method '[^']+': Error: )?/, '')); }
  }
  return <section className="guide-card" aria-labelledby="guide-card-title">
    <span className="guide-card-mark" aria-hidden="true"><AudioLines size={22} /></span>
    <div>
      <h2 id="guide-card-title">Talk with Bebo</h2>
      <p>{status.shortcut
        ? <>Press <kbd>{status.shortcut}</kbd> in any app and talk. Bebo comes over, looks at your screen, answers out loud, points things out and does tasks for you. He waits in the top left corner.</>
        : <>Call Bebo and talk. He looks at your screen, answers out loud, points things out and does tasks for you. Other apps are using the shortcuts, so call him with this button or click him in the top left corner.</>}</p>
      {!status.stopShortcut && <p>Another app is also using Ctrl + Alt + Escape. Stop Bebo with the Cancel tab or the Stop button instead.</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
    <button className="primary-button" onClick={() => void open()}>Call Bebo</button>
  </section>;
}
