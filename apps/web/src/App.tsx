import { useMemo, useState } from 'react';

type Result = {
  type: 'image' | 'video';
  metrics: Record<string, number>;
  metadata: Record<string, any>;
  artifacts: Record<string, string>;
  frames?: Array<Record<string, number>>;
};

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function App() {
  const [kind, setKind] = useState<'images' | 'videos'>('images');
  const [reference, setReference] = useState<File | null>(null);
  const [candidate, setCandidate] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const previews = useMemo(() => ({
    reference: reference && reference.type.startsWith('image/') ? URL.createObjectURL(reference) : '',
    candidate: candidate && candidate.type.startsWith('image/') ? URL.createObjectURL(candidate) : '',
  }), [reference, candidate]);

  async function compare() {
    if (!reference || !candidate) {
      setError('Choose both reference and candidate files.');
      return;
    }
    setBusy(true); setError(''); setResult(null);
    const body = new FormData();
    body.append('reference', reference);
    body.append('candidate', candidate);
    try {
      const response = await fetch(`${API}/comparisons/${kind}`, { method: 'POST', body });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || payload.error?.message || 'Comparison failed');
      setResult(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unexpected error');
    } finally {
      setBusy(false);
    }
  }

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><span className="mark">VC</span><div><strong>VisionCompare</strong><small>Computer vision comparison workspace</small></div></div>
      <span className="status"><i /> Local engine</span>
    </header>
    <section className="hero">
      <p className="eyebrow">VISUAL REGRESSION & MEDIA ANALYSIS</p>
      <h1>See what changed.<br/><em>Measure how much.</em></h1>
      <p className="intro">Compare images pixel by pixel or inspect sampled frames across two videos. Results stay in your local environment.</p>
    </section>

    <section className="panel">
      <div className="panel-head">
        <div><span className="step">01 / INPUT</span><h2>Choose media to compare</h2></div>
        <div className="switch">
          <button className={kind === 'images' ? 'active' : ''} onClick={() => {setKind('images');setResult(null);}}>Images</button>
          <button className={kind === 'videos' ? 'active' : ''} onClick={() => {setKind('videos');setResult(null);}}>Videos</button>
        </div>
      </div>
      <div className="uploads">
        <FilePicker label="Reference" hint="Original / baseline" file={reference} onChange={setReference} accept={kind === 'images' ? 'image/*' : 'video/*'} preview={previews.reference}/>
        <div className="versus">VS</div>
        <FilePicker label="Candidate" hint="New / modified version" file={candidate} onChange={setCandidate} accept={kind === 'images' ? 'image/*' : 'video/*'} preview={previews.candidate}/>
      </div>
      <div className="actions"><span>Maximum file size: 100 MB each</span><button className="primary" disabled={busy || !reference || !candidate} onClick={compare}>{busy ? 'Comparing…' : 'Run comparison'} <b>↗</b></button></div>
      {error && <div className="error">{error}</div>}
    </section>

    {result && <section className="results">
      <div className="section-title"><div><span className="step">02 / ANALYSIS</span><h2>Comparison results</h2></div><span className="success">Complete</span></div>
      <div className="metrics">
        {Object.entries(result.metrics).map(([key, value]) => <div className="metric" key={key}><small>{pretty(key)}</small><strong>{typeof value === 'number' ? value.toFixed(key.toLowerCase().includes('ssim') ? 4 : 2) : value}</strong></div>)}
      </div>
      <div className="artifact-grid">
        {Object.entries(result.artifacts).map(([key, value]) => <figure key={key}><img src={value} alt={pretty(key)}/><figcaption>{pretty(key)}</figcaption></figure>)}
      </div>
      {result.frames && <div className="table-wrap"><h3>Sampled frame metrics</h3><table><thead><tr><th>Sample</th><th>SSIM</th><th>PSNR</th><th>MAE</th><th>RMSE</th></tr></thead><tbody>{result.frames.map((f) => <tr key={f.sample}><td>{f.sample}</td><td>{f.ssim?.toFixed(4)}</td><td>{f.psnr?.toFixed(2)}</td><td>{f.mae?.toFixed(2)}</td><td>{f.rmse?.toFixed(2)}</td></tr>)}</tbody></table></div>}
      <details><summary>Technical metadata</summary><pre>{JSON.stringify(result.metadata, null, 2)}</pre></details>
    </section>}
    <footer><span>VISIONCOMPARE · LOCAL DEVELOPMENT BUILD</span><span>Image metrics are analytical indicators, not semantic judgments.</span></footer>
  </main>;
}

function FilePicker(props: {label: string;hint: string;file: File|null;onChange: (f: File|null)=>void;accept: string;preview: string}) {
  return <label className="file-card">
    <div className="file-top"><span>{props.label}</span><small>{props.hint}</small></div>
    <div className="drop">
      {props.preview ? <img className="preview" src={props.preview} alt="Preview"/> : <div className="upload-icon">＋</div>}
      <strong>{props.file ? props.file.name : 'Choose a file'}</strong>
      <small>{props.file ? `${(props.file.size / 1024 / 1024).toFixed(2)} MB` : 'Browse your device'}</small>
      <input type="file" accept={props.accept} onChange={e => props.onChange(e.target.files?.[0] ?? null)}/>
    </div>
  </label>;
}

function pretty(value: string) {
  return value.replace(/([A-Z])/g, ' $1').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
}
