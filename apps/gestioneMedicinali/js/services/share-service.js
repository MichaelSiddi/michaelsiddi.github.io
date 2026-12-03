export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function canShareFile(file) {
  return Boolean(navigator.canShare?.({ files: [file] }));
}
export async function shareFile(file) {
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
    }
  } else download(file, file.name);
}
export async function copyText(area, toast) {
  try {
    if (!navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(area.value);
    toast('Messaggio copiato.');
  } catch {
    area.focus();
    area.select();
    toast('Testo selezionato. Usa il comando Copia del dispositivo.');
  }
}
export async function shareText(text) {
  try {
    await navigator.share({ text });
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
  }
}
