/**
 * Trae todas las fotos de la página sin esperar a que se llegue a ellas: al bajar ya están. Las
 * que se montan después, como las de otra sección, también. Mientras nadie mira la página van
 * al final de la fila, para no quitarle conexión a la que sí se ve.
 */
export function loadPhotos(seen: boolean) {
  const load = () => {
    for (const img of document.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) {
      img.fetchPriority = seen ? "auto" : "low";
      img.loading = "eager";
    }
  };
  load();
  const observer = new MutationObserver(load);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
