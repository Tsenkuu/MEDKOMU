import React, { useState, useEffect, useCallback, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LayoutDashboard,
  SquarePen,
  CalendarDays,
  ListVideo,
  CheckCheck,
  FileText,
  Images,
  Link2,
  Sparkles,
  ChartNoAxesCombined,
  Send,
  Terminal,
  Settings,
  LogOut,
  Plus,
  Search,
  Sun,
  Moon,
  Menu,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  Upload,
  Play,
  Pause,
  RotateCw,
  Trash2,
  Copy,
  Check,
  Clock,
  HardDrive,
  Activity,
  ShieldCheck,
  X,
  Video,
  Instagram,
  Youtube,
  Facebook,
  Music2,
  PanelLeftClose,
  ExternalLink,
  AlertCircle,
  Download,
} from 'lucide-react';
import { api, send, date, bytes } from './api';
import './style.css';
type Data = Record<string, any>;
const platforms = ['youtube', 'facebook', 'instagram', 'tiktok'];
const platformLabel: Data = {
  youtube: 'YouTube Shorts',
  facebook: 'Facebook Reels',
  instagram: 'Instagram Reels',
  tiktok: 'TikTok',
};
const platformIcons: Data = {
  youtube: Youtube,
  facebook: Facebook,
  instagram: Instagram,
  tiktok: Music2,
};
const statusLabels: Data = {
  draft: 'Draft',
  scheduled: 'Terjadwal',
  pending: 'Menunggu',
  uploading: 'Mengunggah',
  processing: 'Diproses',
  published: 'Terbit',
  failed: 'Gagal',
  paused: 'Dijeda',
  cancelled: 'Dibatalkan',
  action_required: 'Perlu tindakan',
  simulated: 'Simulasi selesai',
  partial: 'Sebagian selesai',
};
const navigation = [
  ['Dashboard', LayoutDashboard],
  ['Buat Konten', SquarePen],
  ['Kalender Konten', CalendarDays],
  ['Antrean Upload', ListVideo],
  ['Konten Terbit', CheckCheck],
  ['Draft', FileText],
  ['Pustaka Media', Images],
  ['Akun Sosial', Link2],
  ['AI Generator', Sparkles],
  ['Analytics', ChartNoAxesCombined],
  ['Telegram Bot', Send],
  ['System Logs', Terminal],
  ['Pengaturan', Settings],
] as const;
function Platform({ name, small = false }: { name: string; small?: boolean }) {
  const Icon = platformIcons[name] || Video;
  return (
    <span className={`platform ${name} ${small ? 'small' : ''}`}>
      <Icon size={small ? 15 : 21} />
    </span>
  );
}
function Badge({ status }: { status: string }) {
  return <span className={`badge ${status}`}>{statusLabels[status] || status}</span>;
}
function Empty({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Video size={26} />
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
      {children}
    </div>
  );
}
function App() {
  const [user, setUser] = useState<Data | null>(null),
    [boot, setBoot] = useState(true),
    [page, setPage] = useState('Dashboard'),
    [editing, setEditing] = useState<Data | null>(null),
    [dark, setDark] = useState(localStorage.getItem('theme') === 'dark'),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState(''),
    [tick, setTick] = useState(0),
    [confirm, setConfirm] = useState<{ text: string; action: () => Promise<void> } | null>(null);
  const notify = useCallback((message: string) => setToast(message), []);
  const refresh = () => setTick((t) => t + 1);
  const act = async (fn: () => Promise<any>, message = 'Perubahan tersimpan.') => {
    try {
      await fn();
      notify(message);
      refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const navigate = (name: string) => {
    setEditing(null);
    setPage(name);
    setMobile(false);
  };
  useEffect(() => {
    api('/auth/me')
      .then(setUser)
      .catch(() =>
        api('/auth/refresh', { method: 'POST' })
          .then(setUser)
          .catch(() => {}),
      )
      .finally(() => setBoot(false));
    const ended = () => setUser(null);
    window.addEventListener('session-ended', ended);
    return () => window.removeEventListener('session-ended', ended);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 6500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (!user) return;
    const events = new EventSource('/api/events');
    events.addEventListener('refresh', refresh);
    return () => events.close();
  }, [user]);
  if (boot)
    return (
      <div className="boot">
        <div className="brand-symbol">
          m<span>.</span>
        </div>
        <p>Menyiapkan ruang kreatif Anda…</p>
      </div>
    );
  if (!user) return <Login onLogin={setUser} />;
  const shared = {
    tick,
    notify,
    act,
    navigate,
    editing,
    edit: (p: Data) => {
      setEditing(p);
      setPage('Buat Konten');
    },
    ask: (text: string, action: () => Promise<void>) => setConfirm({ text, action }),
  };
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''} ${mobile ? 'mobile-open' : ''}`}>
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate('Dashboard');
          }}
        >
          <div className="brand-symbol">
            m<span>.</span>
          </div>
          <div>
            <strong>
              menerimainfo<span>.</span>
            </strong>
            <small>SOCIAL MEDIA MANAGER PRO</small>
          </div>
        </a>
        <div className="workspace">
          <div className="workspace-avatar">M</div>
          <div>
            <b>menerimainfo.mu</b>
            <small>Ruang kerja kreator</small>
          </div>
          <ShieldCheck size={17} />
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          {navigation.map(([label, Icon], i) => (
            <React.Fragment key={label}>
              {i === 8 && <p className="nav-label">TOOLS & PENGATURAN</p>}
              <button
                title={label}
                className={page === label ? 'active' : ''}
                onClick={() => navigate(label)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {label === 'AI Generator' && <small className="ai-tag">AI</small>}
                {page === label && <span className="active-dot" />}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="brand-note">
            <Sparkles size={18} />
            <p>
              Cerita yang bermakna.
              <br />
              <b>Jangkauan lebih luas.</b>
            </p>
          </div>
          <button
            className="logout"
            onClick={() =>
              act(async () => {
                await send('/auth/logout');
                setUser(null);
              }, 'Anda telah keluar.')
            }
          >
            <LogOut size={18} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>
      {mobile && (
        <button
          aria-label="Tutup menu"
          className="sidebar-overlay"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button desktop-toggle"
              aria-label="Lipat sidebar"
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={20} />
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label="Buka menu"
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={21} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={15} />
            <b>{page}</b>
          </div>
          <div className="topbar-right">
            <span className="timezone">
              <Clock size={14} /> Asia/Jakarta
            </span>
            <button aria-label="Ganti tema" className="icon-button" onClick={() => setDark(!dark)}>
              {dark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <div className="user-avatar">{user.username.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <b>{user.username}</b>
              <small>{user.role === 'super_admin' ? 'Super Admin' : 'Editor'}</small>
            </div>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">MENERIMAINFO STUDIO</div>
              <h1>{page === 'Dashboard' ? 'Ruang cerita, satu kendali.' : page}</h1>
              <p>
                {page === 'Dashboard'
                  ? 'Rencanakan, publikasikan, dan kembangkan cerita yang menginspirasi.'
                  : descriptions[page]}
              </p>
            </div>
            {page !== 'Buat Konten' && (
              <button className="button primary" onClick={() => navigate('Buat Konten')}>
                <Plus size={18} />
                Buat Konten
              </button>
            )}
          </div>
          {page === 'Dashboard' ? (
            <Dashboard {...shared} />
          ) : page === 'Buat Konten' ? (
            <Composer {...shared} key={editing?.id || 'new'} />
          ) : page === 'Pustaka Media' ? (
            <MediaLibrary {...shared} />
          ) : page === 'Akun Sosial' ? (
            <Accounts {...shared} />
          ) : page === 'Antrean Upload' ? (
            <Queue {...shared} />
          ) : page === 'Kalender Konten' ? (
            <Calendar {...shared} />
          ) : page === 'Konten Terbit' || page === 'Draft' ? (
            <Posts {...shared} status={page === 'Draft' ? 'draft' : 'published'} />
          ) : page === 'AI Generator' ? (
            <Ai {...shared} />
          ) : page === 'System Logs' ? (
            <Logs {...shared} />
          ) : page === 'Pengaturan' ? (
            <Preferences {...shared} user={user} />
          ) : page === 'Telegram Bot' ? (
            <Telegram {...shared} />
          ) : (
            <Analytics {...shared} />
          )}
          <footer>
            Menerimainfo Social Media Manager Pro{' '}
            <span>Dibuat untuk cerita yang layak dibagikan.</span>
          </footer>
        </main>
      </div>
      {toast && (
        <div role="status" className="toast">
          <AlertCircle size={19} />
          {toast}
          <button aria-label="Tutup notifikasi" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {confirm && (
        <div className="modal-overlay">
          <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="modal">
            <h2 id="confirm-title">Konfirmasi tindakan</h2>
            <p>{confirm.text}</p>
            <div className="actions">
              <button className="button" onClick={() => setConfirm(null)}>
                Batal
              </button>
              <button
                className="button primary"
                onClick={() => {
                  const fn = confirm.action;
                  setConfirm(null);
                  void act(fn);
                }}
              >
                Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
const descriptions: Data = {
  'Buat Konten': 'Satu unggahan, banyak cerita. Siapkan konten untuk setiap platform.',
  'Kalender Konten': 'Jaga ritme publikasi Anda, dalam zona waktu Asia/Jakarta.',
  'Antrean Upload': 'Pantau setiap unggahan dan kelola pekerjaan yang terjadwal.',
  'Konten Terbit': 'Arsip publikasi nyata dari seluruh akun Anda.',
  Draft: 'Ide yang tersimpan, siap disempurnakan.',
  'Pustaka Media': 'Semua aset kreatif Anda dalam satu tempat.',
  'Akun Sosial': 'Kelola koneksi resmi ke platform favorit Anda.',
  'AI Generator': 'Asisten editorial untuk ide, hook, dan caption berbasis sumber.',
  Analytics: 'Kenali performa konten berdasarkan data resmi platform.',
  'Telegram Bot': 'Tetap terhubung dengan ruang kerja, di mana pun Anda berada.',
  'System Logs': 'Aktivitas sistem yang transparan, tanpa menampilkan rahasia.',
  Pengaturan: 'Atur akun, integrasi AI, dan preferensi ruang kerja.',
};
type Shared = {
  editing: Data | null;
  edit: (p: Data) => void;
  tick: number;
  notify: (s: string) => void;
  act: (fn: () => Promise<any>, message?: string) => Promise<void>;
  navigate: (s: string) => void;
  ask: (s: string, fn: () => Promise<void>) => void;
};
function useData(path: string, tick: number) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    api(path)
      .then((d) => {
        if (alive) {
          setData(d);
          setError('');
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [path, tick]);
  return { data, error };
}
function DataError({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="notice error">
      <AlertCircle size={18} />
      {error}
    </div>
  ) : null;
}
function Login({ onLogin }: { onLogin: (u: Data) => void }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reset, setReset] = useState(false);
  return (
    <div className="login-page">
      <section className="login-story">
        <a className="brand">
          <div className="brand-symbol">
            m<span>.</span>
          </div>
          <strong>menerimainfo.</strong>
        </a>
        <div>
          <span className="eyebrow">SATU RUANG. BANYAK CERITA.</span>
          <h1>
            Cerita baik
            <br />
            layak menjangkau
            <br />
            <em>lebih banyak orang.</em>
          </h1>
          <p>Ruang kerja untuk mengelola cerita, membangun koneksi, dan menyebarkan inspirasi.</p>
          <div className="login-platforms">
            {platforms.map((p) => (
              <Platform key={p} name={p} />
            ))}
          </div>
        </div>
        <small>SOCIAL MEDIA MANAGER PRO · MENERIMAINFO.MU</small>
      </section>
      <section className="login-form">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            const f = new FormData(e.currentTarget);
            try {
              if (reset) {
                await send('/auth/reset', { token: f.get('token'), password: f.get('password') });
                setReset(false);
                setError('Password diubah. Silakan masuk.');
              } else
                onLogin(
                  await send('/auth/login', {
                    username: f.get('username'),
                    password: f.get('password'),
                  }),
                );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="eyebrow">SELAMAT DATANG KEMBALI</div>
          <h2>{reset ? 'Reset password' : 'Masuk ke ruang kreatif.'}</h2>
          <p>
            {reset
              ? 'Minta token reset dari Super Admin Anda.'
              : 'Kelola seluruh konten dari satu dashboard.'}
          </p>
          {reset ? (
            <label>
              Token reset
              <input name="token" required autoComplete="off" />
            </label>
          ) : (
            <label>
              Username
              <input name="username" required autoComplete="username" placeholder="Username Anda" />
            </label>
          )}
          <label>
            {reset ? 'Password baru' : 'Password'}
            <input
              name="password"
              type="password"
              required
              minLength={reset ? 12 : 1}
              autoComplete={reset ? 'new-password' : 'current-password'}
              placeholder="Masukkan password"
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? 'Memproses…' : reset ? 'Simpan password' : 'Masuk ke Dashboard'}
          </button>
          <button type="button" className="text-button" onClick={() => setReset(!reset)}>
            {reset ? 'Kembali ke login' : 'Lupa password?'}
          </button>
          <div className="login-security">
            <ShieldCheck size={17} />
            Sesi aman. Konten tetap dalam kendali Anda.
          </div>
        </form>
      </section>
    </div>
  );
}
function Dashboard(s: Shared) {
  const { data: d, error } = useData('/dashboard', s.tick);
  if (!d)
    return (
      <>
        <DataError error={error} />
        <div className="skeleton" />
      </>
    );
  const count = (status: string) =>
    Number(d.stats.find((r: Data) => r.status === status)?.total || 0);
  const total = d.stats.reduce((a: number, r: Data) => a + Number(r.total), 0);
  return (
    <>
      <DataError error={error} />
      <div className="overview-bar">
        <span>
          <span className={`status-dot ${d.mode === 'sandbox' ? 'orange' : ''}`} />
          {d.mode === 'sandbox' ? 'Mode sandbox · publikasi simulasi' : 'Mode live'}
        </span>
        <span>
          {new Date().toLocaleDateString('id-ID', {
            timeZone: 'Asia/Jakarta',
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </span>
      </div>
      <section className="stats-grid">
        {[
          ['Total Konten', total, FileText, 'Seluruh ide & publikasi', 'blue'],
          ['Berhasil Terbit', count('published'), CheckCheck, 'Publikasi nyata', 'green'],
          ['Terjadwal', count('scheduled'), CalendarDays, 'Cerita berikutnya', 'orange'],
          [
            'Perlu Perhatian',
            count('failed') + count('action_required'),
            AlertCircle,
            'Gagal atau perlu tindakan',
            'purple',
          ],
        ].map(([label, value, Icon, detail, color]: any) => (
          <div className="stat-card" key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <span className={`stat-icon ${color}`}>
                <Icon size={19} />
              </span>
            </div>
            <strong>
              {value}
              <span>konten</span>
            </strong>
            <small>{detail}</small>
          </div>
        ))}
      </section>
      <div className="dashboard-columns">
        <section className="panel publication">
          <div className="panel-heading">
            <div>
              <h2>Aktivitas Publikasi</h2>
              <p>Perjalanan cerita Anda selama 14 hari terakhir</p>
            </div>
            <span className="pill">14 hari terakhir</span>
          </div>
          <div className="chart">
            <div className="chart-labels">
              <span>Publikasi</span>
              <span>0</span>
            </div>
            <div className="chart-grid">
              {d.activity.length ? (
                d.activity.map((r: Data) => (
                  <div
                    className="chart-bar"
                    title={`${r.day}: ${r.total} publikasi`}
                    style={{
                      height: `${Math.max(8, (r.total / Math.max(...d.activity.map((a: Data) => a.total))) * 85)}%`,
                    }}
                    key={r.day}
                  >
                    <span>{r.total}</span>
                    <small>{String(r.day).slice(5)}</small>
                  </div>
                ))
              ) : (
                <div className="chart-empty">
                  <ChartNoAxesCombined size={30} />
                  <b>Cerita pertama Anda dimulai di sini</b>
                  <span>Grafik akan terisi setelah publikasi nyata pertama.</span>
                </div>
              )}
            </div>
          </div>
          <div className="chart-foot">
            <span>
              <i />
              Publikasi nyata
            </span>
            <span>Data simulasi tidak masuk statistik</span>
          </div>
        </section>
        <section className="panel accounts-panel">
          <div className="panel-heading">
            <div>
              <h2>Akun Terhubung</h2>
              <p>Satu ruang, berbagai platform</p>
            </div>
            <button
              aria-label="Kelola akun"
              className="icon-button"
              onClick={() => s.navigate('Akun Sosial')}
            >
              <Link2 size={18} />
            </button>
          </div>
          {platforms.map((p) => {
            const a = d.accounts.filter((a: Data) => a.platform === p);
            return (
              <div className="account-row" key={p}>
                <Platform name={p} />
                <div>
                  <b>{platformLabel[p]}</b>
                  <small>
                    {a.length
                      ? `${a.length} akun · ${a.some((a: Data) => a.sandbox) ? 'sandbox' : 'terhubung'}`
                      : 'Belum terhubung'}
                  </small>
                </div>
                <button
                  title={`Kelola ${p}`}
                  className="icon-button"
                  onClick={() => s.navigate('Akun Sosial')}
                >
                  {a.length ? <Check size={17} /> : <Plus size={17} />}
                </button>
              </div>
            );
          })}
          <button className="button full-width" onClick={() => s.navigate('Akun Sosial')}>
            Kelola Akun Sosial
          </button>
        </section>
      </div>
      <div className="dashboard-columns lower">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Konten Terbaru</h2>
              <p>Ide, jadwal, dan publikasi dalam satu alur</p>
            </div>
            <button className="text-button" onClick={() => s.navigate('Kalender Konten')}>
              Lihat kalender <ChevronRight size={15} />
            </button>
          </div>
          <Recent tick={s.tick} navigate={s.navigate} />
        </section>
        <section className="creative-card">
          <div className="creative-icon">
            <Sparkles size={22} />
          </div>
          <span className="eyebrow">ASISTEN KREATIF ANDA</span>
          <h2>
            Ide besar dimulai
            <br />
            dari satu kalimat.
          </h2>
          <p>
            Temukan sudut cerita baru dan susun caption dengan bantuan AI. Anda tetap editornya.
          </p>
          <button className="button" onClick={() => s.navigate('AI Generator')}>
            <Sparkles size={16} />
            Jelajahi AI Generator
          </button>
          <div className="creative-decoration">✳</div>
        </section>
      </div>
      <div className="dashboard-columns lower">
        <section className="panel">
          <div className="panel-heading">
            <h2>Aktivitas Terbaru</h2>
            <span className="live-label">
              <span className="status-dot" />
              Pembaruan otomatis
            </span>
          </div>
          {d.logs.length ? (
            d.logs.map((l: Data) => (
              <div className="activity-row" key={l.id}>
                <Activity size={17} />
                <span>{l.message}</span>
                <small>{date(l.created_at)}</small>
              </div>
            ))
          ) : (
            <p className="subtle padded">Belum ada aktivitas sistem.</p>
          )}
        </section>
        <section className="panel resource-panel">
          <div className="panel-heading">
            <h2>Kesehatan Sistem</h2>
            <HardDrive size={18} />
          </div>
          <div className="resource">
            <span>
              Penyimpanan media
              <b>
                {bytes(Number(d.storage.used))} / {bytes(d.storage.limit)}
              </b>
            </span>
            <progress max={d.storage.limit} value={d.storage.used} />
          </div>
          <div className="resource">
            <span>
              RAM proses API<b>{bytes(d.system.processMemory)}</b>
            </span>
            <span className="subtle">Antrean MySQL · tanpa Redis</span>
          </div>
          <div className="resource">
            <span>
              Antrean menunggu<b>{count('pending')}</b>
            </span>
            <span className="subtle">{count('simulated')} konten simulasi selesai</span>
          </div>
        </section>
      </div>
    </>
  );
}
function Recent({ tick, navigate }: { tick: number; navigate: (s: string) => void }) {
  const { data } = useData('/posts', tick);
  return data?.items.length ? (
    <div className="recent-list">
      {data.items.slice(0, 4).map((p: Data) => (
        <div className="recent-row" key={p.id}>
          <div className="media-mini">
            <Video size={19} />
          </div>
          <div>
            <b>{p.title}</b>
            <small>{date(p.created_at)}</small>
          </div>
          <Badge status={p.status} />
        </div>
      ))}
    </div>
  ) : (
    <Empty
      title="Ruang untuk cerita berikutnya"
      detail="Unggah video pertama dan bagikan inspirasi ke seluruh platform."
    >
      <button className="button" onClick={() => navigate('Buat Konten')}>
        <Plus size={16} />
        Buat konten pertama
      </button>
    </Empty>
  );
}
function Composer(s: Shared) {
  const { data: accounts } = useData('/accounts', s.tick),
    { data: media } = useData('/media', s.tick);
  const [selected, setSelected] = useState<string[]>(
      s.editing?.targets.map((t: Data) => t.account_id) || [],
    ),
    [mediaId, setMediaId] = useState(s.editing?.media_id || ''),
    [uploading, setUploading] = useState(false),
    [progress, setProgress] = useState(0),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState('draft'),
    [title, setTitle] = useState(s.editing?.title || ''),
    [caption, setCaption] = useState(s.editing?.caption || ''),
    [hashtags, setHashtags] = useState(s.editing?.hashtags || ''),
    [overrides, setOverrides] = useState<Data>(
      Object.fromEntries(
        (s.editing?.targets || []).map((t: Data) => [
          t.account_id,
          typeof t.overrides === 'string' ? JSON.parse(t.overrides) : t.overrides,
        ]),
      ),
    ),
    [showOverrides, setShowOverrides] = useState(false);
  const [requestKey] = useState(crypto.randomUUID());
  const item = media?.find((m: Data) => m.id === mediaId);
  const upload = async (file?: File) => {
    if (!file || uploading) return;
    setUploading(true);
    const form = new FormData();
    form.set('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('X-Requested-With', 'menerimainfo');
    xhr.upload.onprogress = (e) =>
      setProgress(e.lengthComputable ? Math.round((e.loaded / e.total) * 100) : 0);
    xhr.onload = () => {
      setUploading(false);
      try {
        const result = JSON.parse(xhr.responseText);
        if (xhr.status >= 400) throw new Error(result.error);
        setMediaId(result.id);
        s.notify(
          result.duplicate
            ? 'Media sudah ada; menggunakan berkas yang sama.'
            : 'Media berhasil diunggah.',
        );
        void s.act(async () => {}, 'Media siap digunakan.');
      } catch (e) {
        s.notify((e as Error).message);
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      s.notify('Koneksi unggahan terputus.');
    };
    xhr.send(form);
  };
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const publish = async () => {
          setBusy(true);
          try {
            await send('/posts', {
              title,
              caption,
              hashtags,
              mediaId: mediaId || null,
              accounts: selected,
              privacy: f.get('privacy'),
              action,
              scheduledAt:
                action === 'schedule'
                  ? new Date(`${f.get('schedule')}:00+07:00`).toISOString()
                  : null,
              overrides,
              editId: s.editing?.id,
              idempotencyKey: requestKey,
            });
            s.notify('Konten berhasil disimpan.');
            s.navigate(action === 'draft' ? 'Draft' : 'Antrean Upload');
          } finally {
            setBusy(false);
          }
        };
        if (action !== 'draft')
          s.ask(
            'Kirim konten ke akun terpilih sesuai mode server? Akun sandbox hanya menjalankan simulasi. Akun live dapat mempublikasikan video jika diaktifkan.',
            publish,
          );
        else void s.act(publish);
      }}
    >
      <div className="composer-grid">
        <div className="stack">
          <section className="panel form-panel">
            <h2>Media konten</h2>
            <p className="subtle">Unggah sekali, gunakan untuk beberapa akun.</p>
            <label
              className={`dropzone ${uploading ? 'uploading' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void upload(e.dataTransfer.files[0]);
              }}
            >
              <input
                type="file"
                accept="video/mp4,video/quicktime,image/jpeg,image/png"
                onChange={(e) => void upload(e.target.files?.[0])}
                disabled={uploading}
              />
              <Upload size={30} />
              <b>
                {uploading ? `Mengunggah ${progress}%` : 'Tarik media ke sini, atau pilih berkas'}
              </b>
              <span>MP4, MOV, JPG, PNG · maksimal sesuai konfigurasi server</span>
              <small>Untuk Reels & Shorts: video vertikal 9:16, minimal 540 × 960.</small>
              {uploading && <progress max={100} value={progress} />}
            </label>
            <label>
              Atau pilih dari pustaka
              <select value={mediaId} onChange={(e) => setMediaId(e.target.value)}>
                <option value="">Pilih media</option>
                {media?.map((m: Data) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {bytes(m.size)}
                  </option>
                ))}
              </select>
            </label>
            {item && (
              <div className="inline-preview">
                {item.mime.startsWith('video') ? (
                  <video controls src={`/api/media/${mediaId}/file`} />
                ) : (
                  <img alt={item.name} src={`/api/media/${mediaId}/file`} />
                )}
                <div>
                  <b>{item.name}</b>
                  <p>
                    {item.width} × {item.height} ·{' '}
                    {item.duration ? `${Math.round(item.duration)} detik` : 'Gambar'} ·{' '}
                    {bytes(item.size)}
                  </p>
                </div>
              </div>
            )}
          </section>
          <section className="panel form-panel">
            <h2>Ceritakan konten Anda</h2>
            <label>
              Judul
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={255}
                placeholder="Judul yang mengundang rasa ingin tahu"
              />
            </label>
            <label>
              Caption
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={5}
                maxLength={10000}
                placeholder="Apa cerita di balik video ini?"
              />
            </label>
            <label>
              Hashtag
              <input
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#menerimainfo #sejarah #edukasi"
              />
            </label>
            <button
              type="button"
              className="text-button"
              onClick={() => setShowOverrides(!showOverrides)}
            >
              Sesuaikan teks per akun <ChevronRight size={15} />
            </button>
            {showOverrides &&
              selected.map((id) => (
                <div className="override" key={id}>
                  <b>{accounts?.find((a: Data) => a.id === id)?.name}</b>
                  {['title', 'caption', 'hashtags'].map((key) => (
                    <label key={key}>
                      {key}
                      <input
                        value={overrides[id]?.[key] || ''}
                        placeholder="Gunakan teks utama"
                        onChange={(e) =>
                          setOverrides({
                            ...overrides,
                            [id]: { ...overrides[id], [key]: e.target.value },
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ))}
          </section>
        </div>
        <div className="stack">
          <section className="panel form-panel">
            <h2>Tujuan publikasi</h2>
            <p className="subtle">Pilih satu atau beberapa akun.</p>
            {accounts?.length ? (
              accounts.map((a: Data) => (
                <label className="account-choice" key={a.id}>
                  <Platform name={a.platform} small />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.sandbox ? 'Simulasi lokal' : platformLabel[a.platform]}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={selected.includes(a.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, a.id]
                          : selected.filter((id) => id !== a.id),
                      )
                    }
                  />
                </label>
              ))
            ) : (
              <p className="notice">Belum ada akun. Hubungkan akun di menu Akun Sosial.</p>
            )}
            <label>
              Privasi
              <select name="privacy" defaultValue={s.editing?.privacy || 'private'}>
                <option value="private">Privat</option>
                <option value="unlisted">Tidak tercantum (YouTube)</option>
                <option value="public">Publik</option>
              </select>
            </label>
            <p className="subtle">
              Facebook Page dan Instagram memerlukan pilihan publik. TikTok masuk ke inbox draft.
            </p>
          </section>
          <section className="panel form-panel">
            <h2>Waktu publikasi</h2>
            {[
              ['draft', 'Simpan sebagai draft'],
              ['publish', 'Publikasikan sekarang'],
              ['schedule', 'Jadwalkan publikasi'],
            ].map(([v, l]) => (
              <label className="radio-label" key={v}>
                <input
                  type="radio"
                  name="action"
                  value={v}
                  checked={action === v}
                  onChange={() => setAction(v)}
                />
                {l}
              </label>
            ))}
            {action === 'schedule' && (
              <label>
                Jadwal (WIB)
                <input name="schedule" type="datetime-local" required />
              </label>
            )}
            <button disabled={busy || uploading} className="button primary full-width">
              <Send size={17} />
              {busy
                ? 'Menyimpan…'
                : action === 'draft'
                  ? 'Simpan Draft'
                  : action === 'schedule'
                    ? 'Jadwalkan Konten'
                    : 'Kirim ke Antrean'}
            </button>
            <p className="subtle">
              Periksa fakta sejarah dan hak penggunaan media sebelum mempublikasikan.
            </p>
          </section>
        </div>
      </div>
    </form>
  );
}
function Accounts(s: Shared) {
  const { data: accounts, error } = useData('/accounts', s.tick),
    { data: cap } = useData('/accounts/capabilities', s.tick);
  return (
    <>
      <DataError error={error} />
      <div className="notice">
        <ShieldCheck size={19} />
        Koneksi menggunakan OAuth resmi. Sandbox tidak mengakses akun media sosial nyata.
      </div>
      <div className="account-cards">
        {platforms.map((p) => (
          <section className="panel form-panel" key={p}>
            <div className="section-title">
              <Platform name={p} />
              <h2>{platformLabel[p]}</h2>
            </div>
            <p className="subtle">{cap?.find((a: Data) => a.platform === p)?.notes}</p>
            {accounts
              ?.filter((a: Data) => a.platform === p)
              .map((a: Data) => (
                <div className="connected-account" key={a.id}>
                  <b>{a.name}</b>
                  <Badge status={a.sandbox ? 'simulated' : a.status} />
                  <p>
                    {a.expires_at
                      ? `Token berakhir ${date(a.expires_at)}`
                      : 'Masa berlaku token: tidak tersedia'}
                  </p>
                  <small>Izin: {a.scopes || 'Belum tersedia'}</small>
                  <button
                    className="text-button danger"
                    onClick={() =>
                      s.ask('Hapus koneksi akun ini?', async () => {
                        await api(`/accounts/${a.id}`, { method: 'DELETE' });
                      })
                    }
                  >
                    Hapus koneksi
                  </button>
                </div>
              ))}
            <div className="actions">
              <button
                className="button primary"
                onClick={() =>
                  s.act(async () => {
                    const r = await api(`/accounts/oauth/${p}/start`);
                    window.location.assign(r.url);
                  }, 'Membuka OAuth…')
                }
              >
                <Link2 size={16} />
                Hubungkan OAuth
              </button>
              {cap?.some((a: Data) => a.mode === 'sandbox') && (
                <button
                  className="button"
                  onClick={() =>
                    s.act(
                      () => send('/accounts/sandbox', { platform: p }),
                      'Akun simulasi ditambahkan.',
                    )
                  }
                >
                  <Plus size={16} />
                  Sandbox
                </button>
              )}
            </div>
            <small className="subtle">
              {cap?.find((a: Data) => a.platform === p)?.configured
                ? 'Client ID telah dikonfigurasi.'
                : 'Client ID belum dikonfigurasi di server.'}
            </small>
          </section>
        ))}
      </div>
    </>
  );
}
function Queue(s: Shared) {
  const { data: jobs, error } = useData('/queue', s.tick);
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Antrean publikasi</h2>
        <span className="live-label">
          <span className="status-dot" />
          Pembaruan setiap 5 detik
        </span>
      </div>
      <DataError error={error} />
      {!jobs?.length ? (
        <Empty
          title="Antrean masih kosong"
          detail="Konten yang dikirim atau dijadwalkan akan muncul di sini."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Konten / platform</th>
                <th>Status</th>
                <th>Progres</th>
                <th>Jadwal WIB</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j: Data) => (
                <tr key={j.id}>
                  <td>
                    <div className="table-content">
                      <Platform name={j.platform} small />
                      <div>
                        <b>{j.title}</b>
                        <small>{j.name}</small>
                        {j.error && <p className="job-error">{j.error}</p>}
                        {j.external_url && (
                          <a href={j.external_url} target="_blank" rel="noreferrer">
                            Lihat publikasi <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge status={j.status} />
                    {!!j.sandbox && <small>Sandbox</small>}
                  </td>
                  <td>
                    <progress max={100} value={j.progress} />
                    <small>
                      {j.progress}% tahapan · percobaan {j.attempts}
                    </small>
                  </td>
                  <td>{date(j.available_at)}</td>
                  <td>
                    <div className="actions">
                      {[
                        ['pause', Pause, 'Jeda'],
                        ['resume', Play, 'Lanjutkan'],
                        ['retry', RotateCw, 'Coba lagi'],
                        ['cancel', X, 'Batalkan'],
                      ]
                        .filter(([a]) =>
                          a === 'pause'
                            ? ['pending', 'scheduled'].includes(j.status)
                            : a === 'resume'
                              ? j.status === 'paused'
                              : a === 'retry'
                                ? j.status === 'failed'
                                : ['pending', 'scheduled', 'paused', 'failed'].includes(j.status),
                        )
                        .map(([a, Icon, label]: any) => (
                          <button
                            title={label}
                            aria-label={`${label} ${j.title}`}
                            className="icon-button"
                            key={a}
                            onClick={() =>
                              s.ask(`${label} antrean “${j.title}”?`, async () => {
                                await send(`/queue/${j.id}/${a}`);
                              })
                            }
                          >
                            <Icon size={17} />
                          </button>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function Posts(s: Shared & { status: string }) {
  const { data, error } = useData(`/posts?status=${s.status}`, s.tick);
  return (
    <section className="panel">
      <DataError error={error} />
      {!data?.items.length ? (
        <Empty
          title={s.status === 'draft' ? 'Belum ada draft' : 'Belum ada publikasi nyata'}
          detail={
            s.status === 'draft'
              ? 'Simpan ide Anda melalui halaman Buat Konten.'
              : 'Hasil sandbox hanya tampil di antrean sebagai simulasi.'
          }
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Konten</th>
                <th>Platform</th>
                <th>Status</th>
                <th>Dibuat</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((p: Data) => (
                <tr key={p.id}>
                  <td>
                    <b>{p.title}</b>
                    <small>{p.caption.slice(0, 80)}</small>
                  </td>
                  <td>
                    <div className="actions">
                      {p.targets.map((t: Data) => (
                        <Platform name={t.platform} small key={t.id} />
                      ))}
                    </div>
                  </td>
                  <td>
                    <Badge status={p.status} />
                  </td>
                  <td>{date(p.created_at)}</td>
                  <td>
                    <div className="actions">
                      {s.status === 'draft' && (
                        <button
                          className="icon-button"
                          title="Edit dan publikasikan"
                          onClick={() => s.edit(p)}
                        >
                          <SquarePen size={17} />
                        </button>
                      )}
                      <button
                        className="icon-button"
                        title="Duplikasi"
                        onClick={() =>
                          s.act(() => send(`/posts/${p.id}/duplicate`), 'Salinan draft dibuat.')
                        }
                      >
                        <Copy size={17} />
                      </button>
                      {s.status === 'draft' && (
                        <button
                          className="icon-button danger"
                          title="Hapus draft"
                          onClick={() =>
                            s.ask('Hapus draft ini?', async () => {
                              await api(`/posts/${p.id}`, { method: 'DELETE' });
                            })
                          }
                        >
                          <Trash2 size={17} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function MediaLibrary(s: Shared) {
  const [q, setQ] = useState(''),
    [preview, setPreview] = useState<Data | null>(null);
  const { data, error } = useData(`/media?q=${encodeURIComponent(q)}`, s.tick);
  return (
    <>
      <div className="toolbar">
        <label className="search-input">
          <Search size={18} />
          <input placeholder="Cari nama media…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="button" onClick={() => s.navigate('Buat Konten')}>
          <Upload size={17} />
          Unggah Media
        </button>
      </div>
      <DataError error={error} />
      {!data?.length ? (
        <section className="panel">
          <Empty
            title="Pustaka kreatif Anda"
            detail="Unggah video atau gambar melalui Buat Konten untuk memulai."
          />
        </section>
      ) : (
        <div className="media-grid">
          {data.map((m: Data) => (
            <article className="panel media-card" key={m.id}>
              <button className="media-cover" onClick={() => setPreview(m)}>
                {m.mime.startsWith('image') ? (
                  <img src={`/api/media/${m.id}/file`} alt={m.name} />
                ) : (
                  <>
                    <Video size={35} />
                    <span>{Math.round(m.duration || 0)} detik</span>
                  </>
                )}
              </button>
              <div className="media-detail">
                <b title={m.name}>{m.name}</b>
                <p>
                  {m.width} × {m.height} · {bytes(m.size)}
                </p>
                <div className="actions">
                  <span className="pill">{m.category}</span>
                  <button
                    className="icon-button danger"
                    aria-label={`Hapus ${m.name}`}
                    onClick={() =>
                      s.ask(
                        'Hapus media? Berkas yang digunakan konten tidak dapat dihapus.',
                        async () => {
                          await api(`/media/${m.id}`, { method: 'DELETE' });
                        },
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {preview && (
        <div className="modal-overlay">
          <div className="modal media-modal">
            <div className="panel-heading">
              <h2>{preview.name}</h2>
              <button
                aria-label="Tutup pratinjau"
                className="icon-button"
                onClick={() => setPreview(null)}
              >
                <X />
              </button>
            </div>
            {preview.mime.startsWith('video') ? (
              <video autoPlay controls src={`/api/media/${preview.id}/file`} />
            ) : (
              <img src={`/api/media/${preview.id}/file`} alt={preview.name} />
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const category = String(new FormData(e.currentTarget).get('category'));
                void s.act(async () => {
                  await send(`/media/${preview.id}`, { category }, 'PATCH');
                  setPreview({ ...preview, category });
                });
              }}
            >
              <label>
                Kategori media
                <input name="category" defaultValue={preview.category} required maxLength={80} />
              </label>
              <button className="button">Simpan Kategori</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
function Calendar(s: Shared) {
  const { data, error } = useData('/posts', s.tick);
  const [month, setMonth] = useState(new Date()),
    [view, setView] = useState('month'),
    [filter, setFilter] = useState(''),
    [status, setStatus] = useState(''),
    [selectedPost, setSelectedPost] = useState<Data | null>(null);
  const move = (step: number) =>
    setMonth(
      view === 'month'
        ? new Date(month.getFullYear(), month.getMonth() + step, 1)
        : new Date(
            month.getFullYear(),
            month.getMonth(),
            month.getDate() + step * (view === 'week' ? 7 : 1),
          ),
    );
  const start = new Date(Date.UTC(month.getFullYear(), month.getMonth(), 1));
  const pad = (start.getUTCDay() + 6) % 7;
  const days = Array.from({ length: view === 'month' ? 42 : view === 'week' ? 7 : 1 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(view === 'month' ? 1 - pad + i : month.getDate() + i);
    return d;
  });
  const key = (d: Date) => d.toISOString().slice(0, 10);
  return (
    <section className="panel calendar-panel">
      <div className="calendar-toolbar">
        <div className="actions">
          <button aria-label="Bulan sebelumnya" className="icon-button" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <h2>{month.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h2>
          <button aria-label="Bulan berikutnya" className="icon-button" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
        <div className="actions">
          <select
            aria-label="Filter platform"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Semua platform</option>
            {platforms.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            {Object.entries(statusLabels).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Tampilan kalender"
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            <option value="month">Bulanan</option>
            <option value="week">Mingguan</option>
            <option value="day">Harian</option>
          </select>
        </div>
      </div>
      <DataError error={error} />
      <p className="subtle padded">
        Geser kartu ke tanggal lain untuk menjadwalkan pukul 09.00 WIB. Maksimal 50 konten terbaru.
      </p>
      <div className={`calendar-grid ${view}`}>
        {days.map((d) => (
          <div
            className={`calendar-day ${d.getUTCMonth() !== month.getMonth() ? 'muted' : ''}`}
            key={key(d)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              if (id)
                s.ask(`Pindahkan jadwal ke ${key(d)} pukul 09.00 WIB?`, async () => {
                  await send(
                    `/posts/${id}/schedule`,
                    { scheduledAt: `${key(d)}T09:00:00+07:00` },
                    'PATCH',
                  );
                });
            }}
          >
            <div className="day-title">
              <small>{d.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'UTC' })}</small>
              <b>{d.getUTCDate()}</b>
            </div>
            {data?.items
              .filter(
                (p: Data) =>
                  p.scheduled_at &&
                  new Date(p.scheduled_at + 'Z').toLocaleDateString('sv-SE', {
                    timeZone: 'Asia/Jakarta',
                  }) === key(d) &&
                  (!filter || p.targets.some((t: Data) => t.platform === filter)) &&
                  (!status || p.status === status),
              )
              .map((p: Data) => (
                <button
                  className="calendar-event"
                  draggable={['scheduled', 'pending', 'paused'].includes(p.status)}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
                  onClick={() => setSelectedPost(p)}
                  key={p.id}
                >
                  <span>
                    {new Date(p.scheduled_at + 'Z').toLocaleTimeString('id-ID', {
                      timeZone: 'Asia/Jakarta',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <b>{p.title}</b>
                  <div>
                    {p.targets.map((t: Data) => (
                      <Platform name={t.platform} small key={t.id} />
                    ))}
                  </div>
                </button>
              ))}
          </div>
        ))}
      </div>
      {selectedPost && (
        <div className="modal-overlay">
          <div
            className="modal media-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Detail jadwal"
          >
            <div className="panel-heading">
              <h2>{selectedPost.title}</h2>
              <button
                className="icon-button"
                aria-label="Tutup detail jadwal"
                onClick={() => setSelectedPost(null)}
              >
                <X />
              </button>
            </div>
            {selectedPost.media_id && (
              <video
                controls
                src={`/api/media/${selectedPost.media_id}/file`}
                style={{ maxHeight: '32vh' }}
              />
            )}
            <p>{selectedPost.caption}</p>
            <Badge status={selectedPost.status} />
            {['scheduled', 'pending', 'paused'].includes(selectedPost.status) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = String(new FormData(e.currentTarget).get('scheduledAt'));
                  void s.act(async () => {
                    await send(
                      `/posts/${selectedPost.id}/schedule`,
                      { scheduledAt: `${value}:00+07:00` },
                      'PATCH',
                    );
                    setSelectedPost(null);
                  });
                }}
              >
                <label>
                  Jadwal baru (WIB)
                  <input
                    name="scheduledAt"
                    type="datetime-local"
                    required
                    defaultValue={new Date(
                      Date.parse(selectedPost.scheduled_at + 'Z') + 7 * 3600000,
                    )
                      .toISOString()
                      .slice(0, 16)}
                  />
                </label>
                <div className="actions">
                  <button className="button primary">Simpan Jadwal</button>
                  <button
                    type="button"
                    className="button danger"
                    onClick={() => {
                      const id = selectedPost.id;
                      setSelectedPost(null);
                      s.ask('Batalkan seluruh tujuan publikasi konten ini?', async () => {
                        await send(`/posts/${id}/cancel`);
                      });
                    }}
                  >
                    Batalkan Jadwal
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
function Ai(s: Shared) {
  const { data: providers } = useData('/ai/providers', s.tick);
  const [result, setResult] = useState<Data | null>(null),
    [busy, setBusy] = useState(false);
  return (
    <div className="composer-grid">
      <section className="panel form-panel">
        <div className="section-title">
          <Sparkles />
          <h2>Temukan sudut cerita Anda</h2>
        </div>
        <p className="subtle">
          AI menyusun draft berdasarkan bahan sumber. Verifikasi fakta tetap dilakukan editor.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void s.act(async () => {
              setBusy(true);
              try {
                setResult(
                  await send('/ai/generate', {
                    provider: f.get('provider'),
                    kind: f.get('kind'),
                    topic: f.get('topic'),
                    sources: f.get('sources'),
                    consent: true,
                  }),
                );
              } finally {
                setBusy(false);
              }
            }, 'Draft AI siap diperiksa.');
          }}
        >
          <label>
            Provider
            <select name="provider" required>
              <option value="">Pilih provider</option>
              {providers?.map((p: Data) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {p.model}
                </option>
              ))}
            </select>
          </label>
          <label>
            Jenis konten
            <select name="kind">
              <option value="caption">Caption per platform</option>
              <option value="judul">Alternatif judul</option>
              <option value="hook">Hook video</option>
              <option value="hashtag">Hashtag</option>
              <option value="ide">Ide konten</option>
              <option value="deskripsi">Deskripsi YouTube</option>
            </select>
          </label>
          <label>
            Topik
            <textarea
              name="topic"
              required
              minLength={10}
              rows={3}
              placeholder="Contoh: peran pendidikan dalam sejarah Muhammadiyah"
            />
          </label>
          <label>
            Bahan sumber untuk diperiksa
            <textarea
              name="sources"
              required
              minLength={10}
              rows={5}
              placeholder="Tempel fakta, kutipan yang sudah diperiksa, dan rujukannya. AI tidak mengambil sumber secara otomatis."
            />
          </label>
          <label className="radio-label">
            <input type="checkbox" required />
            Saya menyetujui pengiriman bahan ke provider AI dan biaya API yang berlaku.
          </label>
          <button className="button primary" disabled={busy || !providers?.length}>
            <Sparkles size={17} />
            {busy ? 'Menyusun draft…' : 'Buat Draft AI'}
          </button>
          {!providers?.length && <p className="notice">Tambahkan provider melalui Pengaturan.</p>}
        </form>
      </section>
      <section className="panel form-panel">
        <h2>Meja editorial</h2>
        {result ? (
          <>
            <Badge status={result.approved ? 'Disetujui' : 'Perlu verifikasi fakta'} />
            <div className="ai-result">{result.result}</div>
            <div className="actions">
              <button
                className="button"
                onClick={() =>
                  s.act(() => navigator.clipboard.writeText(result.result), 'Teks disalin.')
                }
              >
                <Copy size={16} />
                Salin
              </button>
              <button
                className="button primary"
                onClick={() =>
                  s.ask(
                    'Anda sudah memeriksa seluruh fakta dan sumber dalam draft ini?',
                    async () => {
                      await send(`/ai/${result.id}/approve`);
                      setResult({ ...result, approved: true });
                    },
                  )
                }
              >
                <Check size={16} />
                Setujui
              </button>
            </div>
          </>
        ) : (
          <Empty
            title="Ide Anda, diperkaya AI"
            detail="Hasil generator muncul di sini sebagai draft dan tidak dipublikasikan otomatis."
          />
        )}
      </section>
    </div>
  );
}
function Logs(s: Shared) {
  const [q, setQ] = useState(''),
    [category, setCategory] = useState('');
  const { data, error } = useData(`/logs?q=${encodeURIComponent(q)}&category=${category}`, s.tick);
  return (
    <section className="panel">
      <div className="toolbar padded">
        <label className="search-input">
          <Search size={17} />
          <input placeholder="Cari log…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select
          aria-label="Kategori log"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Semua kategori</option>
          {['upload', 'api', 'scheduler', 'auth', 'telegram', 'system'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <a
          className="button"
          href={`/api/logs?export=true&q=${encodeURIComponent(q)}&category=${category}`}
          download
        >
          <Download size={16} />
          Ekspor
        </a>
      </div>
      <DataError error={error} />
      <div className="terminal">
        <div className="terminal-title">
          <span />
          <span />
          <span />
          <b>menerimainfo / system logs</b>
          <small>LIVE</small>
        </div>
        {data?.length ? (
          data.map((l: Data) => (
            <div className={`log-line ${l.level}`} key={l.id}>
              <time>{date(l.created_at)}</time>
              <b>[{l.category}]</b>
              <span>{l.message}</span>
            </div>
          ))
        ) : (
          <p>Menunggu aktivitas sistem…</p>
        )}
      </div>
    </section>
  );
}
function Preferences(s: Shared & { user: Data }) {
  const { data: d, error } = useData('/settings', s.tick);
  const { data: sessions } = useData('/auth/sessions', s.tick);
  const { data: users } = useData('/auth/users', s.tick);
  const [updateInfo, setUpdateInfo] = useState<Data | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  return (
    <div className="composer-grid">
      <div className="stack">
        <section className="panel form-panel">
          <h2>Profil & keamanan</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void s.act(
                () => send('/auth/profile', Object.fromEntries(f), 'PATCH'),
                'Profil diubah. Silakan masuk kembali.',
              );
            }}
          >
            <label>
              Username
              <input name="username" defaultValue={s.user.username} required minLength={3} />
            </label>
            <label>
              Password saat ini
              <input
                name="currentPassword"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            <label>
              Password baru
              <input
                name="password"
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
              />
            </label>
            <button className="button primary">Perbarui Profil</button>
          </form>
        </section>
        <section className="panel form-panel">
          <h2>Provider AI</h2>
          <p className="subtle">
            Kunci disimpan dengan AES-256-GCM dan tidak dikirim kembali ke browser.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void s.act(() =>
                send(
                  `/ai/providers/${f.get('provider')}`,
                  { model: f.get('model'), baseUrl: f.get('baseUrl'), key: f.get('key') },
                  'PUT',
                ),
              );
            }}
          >
            <label>
              Provider
              <select name="provider">
                {['openai', 'openrouter', 'gemini', 'anthropic', 'custom'].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Model
              <input name="model" required placeholder="ID model sesuai provider" />
            </label>
            <label>
              Base URL
              <input name="baseUrl" required type="url" defaultValue="https://api.openai.com/v1" />
            </label>
            <label>
              API key
              <input name="key" type="password" autoComplete="off" required />
            </label>
            <button className="button primary">Simpan Provider</button>
          </form>
        </section>
        <section className="panel form-panel">
          <h2>Manajemen pengguna</h2>
          {users?.map((u: Data) => (
            <div className="session-row" key={u.id}>
              <span>
                {u.username}
                <small>{u.role}</small>
              </span>
              <button
                className="text-button"
                onClick={() =>
                  s.act(async () => {
                    const r = await send(`/auth/users/${u.id}/reset`);
                    await navigator.clipboard.writeText(r.token);
                  }, 'Token reset disalin. Berlaku 15 menit; bagikan secara privat.')
                }
              >
                Token reset
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void s.act(() => send('/auth/users', Object.fromEntries(f)), 'Pengguna ditambahkan.');
            }}
          >
            <label>
              Username baru
              <input name="username" required minLength={3} />
            </label>
            <label>
              Password
              <input name="password" type="password" minLength={12} required />
            </label>
            <label>
              Role
              <select name="role">
                <option value="editor">Editor</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </label>
            <button className="button">Tambah Pengguna</button>
          </form>
        </section>
      </div>
      <div className="stack">
        <section className="panel form-panel">
          <h2>Konfigurasi server</h2>
          <DataError error={error} />
          {d && (
            <dl>
              {[
                ['Versi aplikasi', d.version ? `v${d.version}` : 'v0.1.0'],
                ['Mode', d.mode],
                ['Publikasi nyata', d.liveEnabled ? 'Diaktifkan' : 'Dinonaktifkan'],
                ['Zona waktu', d.timezone],
                ['Concurrent upload', d.concurrency],
                ['Batas upload', bytes(d.maxUpload)],
                ['Kapasitas media', bytes(d.storageLimit)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
            <button
              type="button"
              className="button"
              disabled={checkingUpdate}
              onClick={async () => {
                setCheckingUpdate(true);
                try {
                  setUpdateInfo(await api('/system/update-check'));
                } catch (err) {
                  s.notify((err as Error).message);
                } finally {
                  setCheckingUpdate(false);
                }
              }}
            >
              {checkingUpdate ? 'Memeriksa GitHub...' : 'Cek Update GitHub'}
            </button>
            {updateInfo && (
              <div className="notice">
                {updateInfo.updateAvailable ? (
                  <>
                    <strong>Versi baru tersedia: {updateInfo.latestVersion}</strong> (saat ini{' '}
                    {updateInfo.currentVersion}). Jalankan <code>update</code> (Windows) atau{' '}
                    <code>bash update.sh</code> (Linux) di direktori proyek.
                  </>
                ) : (
                  <>
                    Aplikasi sudah pada versi terbaru ({updateInfo.currentVersion}
                    {updateInfo.latestVersion ? ` / GitHub ${updateInfo.latestVersion}` : ''}).
                  </>
                )}
              </div>
            )}
          </div>
          <p className="notice">
            Konfigurasi server diubah melalui .env oleh administrator deployment.
          </p>
        </section>
        <section className="panel form-panel">
          <h2>Sesi login</h2>
          {sessions
            ?.filter((r: Data) => !r.revoked_at)
            .map((r: Data) => (
              <div className="session-row" key={r.id}>
                <span>
                  {date(r.created_at)}
                  <small>Berakhir {date(r.expires_at)}</small>
                </span>
                <button
                  className="icon-button danger"
                  aria-label="Cabut sesi"
                  onClick={() =>
                    s.ask('Cabut sesi ini?', async () => {
                      await api(`/auth/sessions/${r.id}`, { method: 'DELETE' });
                    })
                  }
                >
                  <LogOut size={17} />
                </button>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}
function Telegram(s: Shared) {
  const { data: d, error } = useData('/settings', s.tick);
  return (
    <div className="composer-grid">
      <section className="panel form-panel">
        <div className="section-title">
          <span className="platform telegram">
            <Send />
          </span>
          <h2>Asisten Telegram</h2>
        </div>
        <DataError error={error} />
        <Badge status={d?.telegramConfigured ? 'Dikonfigurasi' : 'Belum dikonfigurasi'} />
        <p>
          Terima notifikasi hasil antrean dan periksa status server dari percakapan privat Telegram.
        </p>
        <dl>
          {[
            ['/start', 'Informasi ruang kerja'],
            ['/queue', 'Ringkasan antrean'],
            ['/status', 'Status pekerjaan'],
            ['/server', 'RAM proses dan uptime'],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>
                <code>{k}</code>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="notice">
          Upload, jadwal, persetujuan, dan AI melalui Telegram belum tersedia pada versi ini.
          Gunakan dashboard untuk tindakan tersebut.
        </div>
      </section>
      <section className="panel form-panel">
        <h2>Hubungkan bot Anda</h2>
        <ol className="instructions">
          <li>Buat bot melalui BotFather.</li>
          <li>Isi TELEGRAM_BOT_TOKEN, TELEGRAM_USER_IDS, dan TELEGRAM_WEBHOOK_SECRET di .env.</li>
          <li>
            Daftarkan webhook HTTPS ke <code>/api/telegram/webhook</code> dengan secret token.
          </li>
          <li>Kirim /start dari User ID yang diizinkan.</li>
        </ol>
        <p className="subtle">Hanya percakapan privat dari whitelist yang diproses.</p>
        <b>{d?.telegramUsers?.length || 0} User ID dalam whitelist</b>
      </section>
    </div>
  );
}
function Analytics(s: Shared) {
  const { data, error } = useData('/analytics', s.tick);
  return (
    <section className="panel">
      <DataError error={error} />
      <Empty
        title="Data nyata, keputusan lebih baik"
        detail={data?.message || 'Menunggu data analytics resmi dari platform.'}
      />
      {data?.items?.length > 0 && (
        <pre className="padded">{JSON.stringify(data.items, null, 2)}</pre>
      )}
    </section>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
