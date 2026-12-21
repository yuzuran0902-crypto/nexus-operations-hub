export function GoogleCalendarIcon({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="3" y="3" width="18" height="18" rx="4" fill="#4285F4"/>
    <path d="M3 9h18V7a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2Z" fill="#34A853"/>
    <path d="M3 9h5v12H7a4 4 0 0 1-4-4V9Z" fill="#FBBC04"/>
    <path d="M16 9h5v8a4 4 0 0 1-4 4h-1V9Z" fill="#EA4335"/>
    <rect x="7" y="7" width="10" height="10" rx="1.5" fill="#fff"/>
    <path d="M10 10.2h4.2v1.4h-2.6v1h2.2V14h-2.2v1H14v1.4h-4V15h.2v-4.8H10Z" fill="#4285F4"/>
  </svg>;
}
