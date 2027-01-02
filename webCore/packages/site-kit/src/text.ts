/** Sin tildes ni mayúsculas, para buscar como se escribe con prisa. */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
