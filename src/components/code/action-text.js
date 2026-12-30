// ============================================================
// Kod bo'limi: AI bajargan amallarni oddiy odam tilida ko'rsatish.
// [davom etyapti, bajarildi, nomi] — buyruq va kod emas, nima bo'layotgani.
// ============================================================

export const ACTION_TEXT = {
  system_info: ['Kompyuter tekshirilyapti', 'Kompyuter tekshirildi', 'Kompyuterni tekshirish'],
  list_apps: ['Ilovalar koʻrilyapti', 'Ilovalar koʻrildi', 'Ilovalarni koʻrish'],
  open_app: ['Ilova ochilyapti', 'Ilova ochildi', 'Ilovani ochish'],
  open_url: ['Sahifa ochilyapti', 'Sahifa ochildi', 'Sahifani ochish'],
  open_settings: ['Sozlamalar ochilyapti', 'Sozlamalar ochildi', 'Sozlamalarni ochish'],
  open_path: ['Ochilyapti', 'Ochildi', 'Ochish'],
  list_dir: ['Papka koʻrilyapti', 'Papka koʻrildi', 'Papkani koʻrish'],
  find_files: ['Fayllar qidirilyapti', 'Fayllar qidirildi', 'Fayllarni qidirish'],
  read_file: ['Fayl oʻqilyapti', 'Fayl oʻqildi', 'Faylni oʻqish'],
  write_file: ['Fayl yozilyapti', 'Fayl yozildi', 'Faylni yozish'],
  move_files: ['Fayllar joylanyapti', 'Fayllar joylandi', 'Fayllarni joylash'],
  delete_files: ['Savatga olinyapti', 'Savatga olindi', 'Savatga olish'],
  run_command: ['Kompyuterda bajarilyapti', 'Bajarildi', 'Kompyuterda bajarish'],
  run_js: ['Hisoblanyapti', 'Hisoblandi', 'Hisoblash'],
  device_info: ['Qurilma koʻrilyapti', 'Qurilma koʻrildi', 'Qurilmani koʻrish'],
  create_agent: ['Agent yaratilyapti', 'Agent yaratildi', 'Agent yaratish'],
  list_agents: ['Agentlar koʻrilyapti', 'Agentlar koʻrildi', 'Agentlarni koʻrish'],
  run_agent: ['Agent sinalyapti', 'Agent ishladi', 'Agentni sinash'],
  remove_agent: ['Agent oʻchirilyapti', 'Agent oʻchirildi', 'Agentni oʻchirish'],
  notify: ['Eslatma yuborilyapti', 'Eslatma yuborildi', 'Eslatma yuborish'],
  remember: ['Eslab qolinyapti', 'Eslab qolindi', 'Eslab qolish'],
  recall: ['Xotira koʻrilyapti', 'Xotira koʻrildi', 'Xotirani koʻrish'],
  forget: ['Xotiradan oʻchirilyapti', 'Xotiradan oʻchirildi', 'Xotiradan oʻchirish'],
  analyze_data: ['Jadval tahlil qilinyapti', 'Jadval tahlil qilindi', 'Jadvalni tahlil qilish'],
};

const FAIL_TEXT = { denied: 'ruxsat berilmadi', blocked: 'xavfsizlik uchun taqiqlangan', error: 'bajarilmadi', cancelled: 'toʻxtatildi' };

export function actionTitle(name, state) {
  const t = ACTION_TEXT[name] || ['Bajarilyapti', 'Bajarildi', 'Amal'];
  if (state === 'running') return t[0];
  if (state === 'ok') return t[1];
  return `${t[2]}: ${FAIL_TEXT[state] || 'toʻxtadi'}`;
}

/** Bu amallar faqat ko'radi — kompyuter ruxsat so'ramaydi. */
export const READ_ONLY = new Set(['system_info', 'list_apps', 'list_dir', 'find_files', 'list_agents', 'notify', 'device_info', 'run_js']);

const WEEKDAY_UZ = { mon: 'dushanba', tue: 'seshanba', wed: 'chorshanba', thu: 'payshanba', fri: 'juma', sat: 'shanba', sun: 'yakshanba' };

function scheduleText(s) {
  if (!s || typeof s !== 'object') return '';
  if (s.kind === 'daily') return `har kuni ${s.time || ''}`.trim();
  if (s.kind === 'weekly') return `har ${WEEKDAY_UZ[String(s.weekday || '').slice(0, 3)] || 'hafta'} ${s.time || ''}`.trim();
  if (s.kind === 'interval' || s.kind === 'hourly') return `har ${s.kind === 'hourly' ? 60 : s.minutes || 60} daqiqada`;
  if (s.kind === 'startup') return 'kompyuter yoqilganda';
  return '';
}

const base = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p || '');

export function argSummary(name, a = {}) {
  switch (name) {
    case 'run_command':
      return { note: a.explanation, code: a.command, badge: a.admin ? 'administrator' : '' };
    case 'run_js':
      return { note: a.explanation, code: a.code };
    case 'open_app':
      return { note: a.name };
    case 'open_url':
      return { note: a.url };
    case 'open_settings':
      return { note: a.page };
    case 'open_path':
    case 'list_dir':
    case 'read_file':
      return { note: base(a.path) };
    case 'write_file':
      return { note: base(a.path), code: typeof a.content === 'string' ? a.content.slice(0, 1500) : '' };
    case 'move_files':
    case 'delete_files':
      return { note: a.explanation };
    case 'find_files':
      return { note: [a.pattern, a.minSizeMB ? `${a.minSizeMB} MB dan katta` : '', a.root ? base(a.root) : ''].filter(Boolean).join(', ') };
    case 'create_agent':
      return { note: [a.name, scheduleText(a.schedule)].filter(Boolean).join(' — '), code: a.script };
    case 'remember':
      return { note: a.text };
    case 'recall':
      return { note: a.query };
    case 'analyze_data':
      return { note: base(a.path || a.file) };
    case 'notify':
      return { note: a.body };
    case 'list_apps':
      return { note: a.query || '' };
    default:
      return {};
  }
}

export function resultSummary(name, r) {
  if (!r) return { text: '' };
  if (!r.ok) return { text: r.denied || r.cancelled ? '' : r.error || '' };
  const v = r.result || {};
  switch (name) {
    case 'system_info': {
      const disks = (v.disks || [])
        .slice(0, 2)
        .map((d) => `${d.mount === '/' ? 'diskda' : `${d.mount} diskda`} ${d.freeGB} GB boʻsh`)
        .join(', ');
      return {
        text: [v.memory && `xotira ${v.memory.usedPercent}% band`, disks].filter(Boolean).join(', '),
        output: [
          [v.osName, v.cpu?.model && `${v.cpu.model} (${v.cpu.cores} yadro)`, v.memory && `RAM ${v.memory.totalGB} GB`].filter(Boolean).join('\n'),
          v.topCpu?.length ? `Protsessorni band qilayotganlar: ${v.topCpu.slice(0, 5).map((p) => `${p.name} ${p.cpu}%`).join(', ')}` : '',
          v.topMemory?.length ? `Xotirani band qilayotganlar: ${v.topMemory.slice(0, 5).map((p) => `${p.name} ${p.memMB} MB`).join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      };
    }
    case 'run_command':
      return { text: v.ok ? '' : 'xato bilan tugadi', output: v.output, warn: !v.ok };
    case 'run_js':
      return { text: '', output: typeof v === 'string' ? v.slice(0, 3000) : JSON.stringify(v, null, 2)?.slice(0, 3000) };
    case 'list_dir':
      return { text: `${v.total ?? (v.entries || []).length} ta narsa bor`, output: (v.entries || []).slice(0, 80).map((e) => `${e.name}${e.type === 'dir' ? '/' : ''}${e.size ? `  (${e.size})` : ''}`).join('\n') };
    case 'find_files':
      return { text: `${v.found ?? (v.results || []).length} ta topildi`, output: (v.results || []).slice(0, 80).map((x) => `${x.path}${x.size ? `  (${x.size})` : ''}`).join('\n') };
    case 'list_apps':
      return { text: v.query ? (v.best ? v.best : 'topilmadi') : `${v.total} ta ilova` };
    case 'read_file':
      return { text: v.size || '', output: v.text ? v.text.slice(0, 3000) : '' };
    case 'write_file':
      return { text: v.created ? 'yangi fayl' : 'yangilandi' };
    case 'move_files':
    case 'delete_files':
      return { text: `${v.done} ta fayl${v.failed?.length ? `, ${v.failed.length} tasi qoldi` : ''}`, output: (v.failed || []).map((f) => `${f.path}: ${f.error}`).join('\n'), warn: Boolean(v.failed?.length) };
    case 'create_agent':
      return { text: v.schedule || '' };
    case 'run_agent':
      return { text: v.exitCode ? 'xato bilan tugadi' : '', output: v.output, warn: Boolean(v.exitCode) };
    case 'list_agents':
      return { text: `${(v.agents || []).length} ta agent` };
    default:
      return { text: '' };
  }
}
