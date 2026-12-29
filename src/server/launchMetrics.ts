// Fixed buckets only. Never retain user-supplied paths, IDs, or document data.
const counters = {
  page_view: 0, auth_signup_success: 0, auth_login_success: 0,
  contact_submitted: 0, guest_open: 0, tool_open: 0, tool_export: 0,
  sponsor_view: 0, sponsor_click: 0,
};
export function countEvent(event: string) {
  if (!Object.hasOwn(counters,event)) return false;
  counters[event as keyof typeof counters]++;
  return true;
}
export function launchSnapshot() { return {...counters}; }
export function sponsor(name?:string, link?:string) {
  if (!name?.trim() || !link) return null;
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return { name: name.trim().slice(0,64), href: url.href };
  } catch { return null; }
}
