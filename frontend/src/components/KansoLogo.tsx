export function KansoMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="29" height="29" stroke="#161614" strokeWidth="2" />
      <rect x="6" y="6" width="9" height="20" fill="#161614" />
      <polygon points="17,6 26,6 17,16" fill="#B8421B" />
      <polygon points="17,16 26,26 17,26" fill="#161614" />
    </svg>
  );
}
