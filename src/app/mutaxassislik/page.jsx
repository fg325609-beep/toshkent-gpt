'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { GraduationCap, Upload, Trash2, CheckCircle2, FileText } from 'lucide-react';
import { fileToDataUrl } from '@/lib/files';
import { showToast } from '@/lib/toast';
import { PageShell, PageHero, Card, Field, Button, InlineLoader, Callout } from '@/components/ui/kit';

// ============================================================
// "Men nimani o'rganishim kerak?" — foydalanuvchi o'z kasbini va shu sohaga
// oid hujjat(lar)ini bersa, AI o'sha materialdan qisqa yo'riqnoma tuzib,
// profiliga saqlaydi. Shundan keyin HAR BIR suhbatda bot o'sha soha bo'yicha
// maxsus yordamchiga aylanadi.
// ============================================================
const EXAMPLES = ['Stomatologiya', 'Yurist', 'Buxgalteriya', 'Marketing', 'Dasturlash', 'Oʻqituvchi'];

export default function MutaxassislikPage() {
  const { status } = useSession();
  const router = useRouter();

  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [field, setField] = useState('');
  const [file, setFile] = useState(null);
  const [teaching, setTeaching] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/expertise')
      .then((r) => r.json())
      .then((data) => {
        if (data?.mutaxassislik) {
          setCurrent(data.mutaxassislik);
          setField(data.mutaxassislik.soha || '');
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [status]);

  async function handleFilePicked(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 15_000_000) {
      showToast('Fayl juda katta (15 MB dan oshmasin).', 'error');
      return;
    }
    const dataUrl = await fileToDataUrl(f);
    setFile({ data: dataUrl.split(',')[1], name: f.name });
  }

  async function handleTeach() {
    if (!field.trim()) {
      showToast('Avval soha nomini kiriting (masalan: Stomatologiya).', 'error');
      return;
    }
    setTeaching(true);
    try {
      const res = await fetch('/api/expertise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: field.trim(), file }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Xatolik yuz berdi.');
      setCurrent(data.mutaxassislik);
      setFile(null);
      showToast(`🎓 Tayyor! Endi "${data.mutaxassislik.soha}" sohasi boʻyicha maxsus yordam bera olaman.`, 'success', 6000);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTeaching(false);
    }
  }

  async function handleClear() {
    if (!confirm('Sohaviy bilimni butunlay oʻchirishni xohlaysizmi?')) return;
    setClearing(true);
    try {
      await fetch('/api/expertise', { method: 'DELETE' });
      setCurrent(null);
      setField('');
      setFile(null);
      showToast('Oʻchirildi.', 'success');
    } finally {
      setClearing(false);
    }
  }

  if (status !== 'authenticated') return null;

  return (
    <PageShell title="Mutaxassislik" subtitle="AI'ni sohangizga moslang" back="/sozlamalar" width="sm">
      <PageHero
        icon={GraduationCap} icon3d="mutaxassislik"
        tone="teal"
        title="Sohangiz boʻyicha ekspert"
        text="Qaysi sohada ishlashingizni ayting va xohlasangiz hujjat (PDF, Word, Excel) yuklang — men undan oʻrganib, aynan sizning sohangiz boʻyicha maxsus yordamchiga aylanaman."
      />

      {loading ? (
        <InlineLoader />
      ) : (
        <>
          {current && (
            <Card accent className="flex items-center gap-3 p-4">
              <span className="tg-chip tg-chip-teal h-10 w-10 rounded-xl">
                <CheckCircle2 size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold">Hozirgi soha: {current.soha}</p>
                <p className="text-[12px] text-[var(--tg-text-3)]">{new Date(current.updatedAt).toLocaleDateString('uz-UZ')}da oʻrgatilgan</p>
              </div>
            </Card>
          )}

          <Card className="space-y-5 p-5">
            <Field label="Soha / kasb">
              <input value={field} onChange={(e) => setField(e.target.value)} placeholder="Masalan: Stomatologiya" className="tg-input" />
            </Field>
            <div className="-mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setField(ex)}
                  className="rounded-full border border-[var(--tg-border)] px-3 py-1 text-[12px] text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)]"
                >
                  {ex}
                </button>
              ))}
            </div>

            <Field label="Hujjat (ixtiyoriy)" hint="PDF, Word yoki Excel — 15 MB gacha">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--tg-border-strong)] bg-[var(--tg-hover)] px-4 py-4 transition hover:border-[var(--tg-gold)]">
                <span className="tg-chip tg-chip-gold h-9 w-9">{file ? <FileText size={17} /> : <Upload size={17} />}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--tg-text-2)]">{file ? file.name : 'Fayl tanlash uchun bosing'}</span>
                <input type="file" accept=".pdf,.docx,.xlsx,.xls" onChange={handleFilePicked} className="hidden" />
              </label>
            </Field>

            <Button icon={GraduationCap} loading={teaching} onClick={handleTeach} full size="lg">
              {teaching ? 'Oʻrganmoqda…' : 'Oʻrgat'}
            </Button>
          </Card>

          {current && (
            <Button variant="danger" icon={Trash2} loading={clearing} onClick={handleClear} full>
              Sohaviy bilimni oʻchirish
            </Button>
          )}

          <Callout icon={GraduationCap} tone="violet" title="Qanday ishlaydi?">
            Hujjatdan qisqa yoʻriqnoma tuziladi va har bir suhbatda hisobga olinadi. Hujjatning oʻzi saqlanmaydi.
          </Callout>
        </>
      )}
    </PageShell>
  );
}
