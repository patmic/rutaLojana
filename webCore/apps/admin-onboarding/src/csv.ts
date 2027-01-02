/** "2026-12-30 14:33" en Loja: Excel la entiende como fecha y se puede ordenar. */
export const csvDate = (iso: string) =>
  new Date(iso).toLocaleString("sv-SE", {
    timeZone: "America/Guayaquil",
    dateStyle: "short",
    timeStyle: "short",
  });

/**
 * Una celda para Excel en español: separa con punto y coma, y los decimales van con coma.
 * Un texto que empieza con =, +, - o @ se abriría como fórmula; se marca como texto.
 */
function cell(value: string | number) {
  if (typeof value === "number") return String(value).replace(".", ",");
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export const toCsv = (rows: (string | number)[][]) =>
  rows.map((r) => r.map(cell).join(";")).join("\r\n");

export function downloadCsv(name: string, rows: (string | number)[][]) {
  // La marca del inicio le dice a Excel que hay tildes.
  const file = new Blob(["\uFEFF", toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
