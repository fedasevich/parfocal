export const supportEmail = "support@parfocal.eu";

export function supportHref(reason: string): string {
  const subject = encodeURIComponent(`Refused upload ${reason}`);
  return `mailto:${supportEmail}?subject=${subject}`;
}
