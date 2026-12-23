export function downloadTaskPointCsv(name: string, rows: (string | number | null)[][]) {
  const text = rows.map((row) => row.map((value) => {
    const raw = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
  const href = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = name.replace(/[\\/:*?"<>|]/g, '-') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
