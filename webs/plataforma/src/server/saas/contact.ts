/** How owners reach us for what the panel does not change. AGENCY_WHATSAPP replaces the number; empty, it is only said, with no link. */
export function agencyChat(message: string): string | undefined {
  const phone = (process.env.AGENCY_WHATSAPP ?? '').replace(/\D/g, '');
  return phone.length >= 11 ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : undefined;
}
